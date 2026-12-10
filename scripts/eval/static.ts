// Measures what the plugin puts in front of the model, without a real model: a stub provider answers every request,
// and the probe plugin records the request bodies. `--base <ref>` measures that commit too and prints the difference.
//   bun run eval:static [--base <git ref>] [--out <file.json>]
import { mkdtemp, rm, symlink } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { PLUGIN_ROOT, Sandbox, lastUserText, newSessionID, systemText, toolExchanges, type ChatBody } from "../../tests/e2e/harness.ts"
import { STUB_ENV, startStubProvider, stubProviderConfig, type StubCall } from "../../tests/e2e/stub-provider.ts"

const MODELS = ["claude-opus-5-5", "claude-fable-5-2", "claude-haiku-5-5", "gpt-6.2-astra"] as const
const LANE_MODELS = ["claude-opus-5-5", "gpt-6.2-astra"] as const
const LANES = ["quick", "unspecified-low", "unspecified-high", "deep-low", "deep-high", "ultrabrain", "visual-engineering", "writing", "artistry", "architect"].map((lane) => `omo/${lane}`)

// System segments in the order OpenCode and the plugin append them; anything before the first marker is the preset.
const SEGMENTS: readonly (readonly [string, string])[] = [
  ["opencode-env", "# Your Model"],
  ["skills", "Skills provide specialized instructions"],
  ["code-mode", "# Code Mode"],
  ["category", "<Category_Context"],
  ["web-research", "## Web search and page retrieval"],
  ["memory", "<!-- senpi-memory"],
]

type Sizes = Record<string, number>
type Report = {
  readonly ref: string
  readonly requests: Record<string, { readonly model: string; readonly system: Sizes; readonly tools: { readonly count: number; readonly chars: number } }>
  readonly toolResults: Record<string, number>
  readonly userInjections: Record<string, number>
}

const tokens = (chars: number): number => Math.round(chars / 4)

function segments(system: string): Sizes {
  const found = SEGMENTS.map(([name, marker]) => [name, system.indexOf(marker)] as const)
    .filter(([, at]) => at >= 0)
    .sort((a, b) => a[1] - b[1])
  const sizes: Sizes = { preset: found[0]?.[1] ?? system.length }
  found.forEach(([name, at], index) => {
    sizes[name] = (found[index + 1]?.[1] ?? system.length) - at
  })
  sizes.total = system.length
  return sizes
}

function firstRequest(box: Sandbox, session: string): ChatBody {
  const body = box.requests(session)[0]
  if (body === undefined) throw new Error(`no request recorded for ${session}`)
  return body
}

async function measure(pluginRoot: string, ref: string): Promise<Report> {
  const queue: StubCall[] = []
  const provider = startStubProvider((body) => {
    const next = queue[0]
    const offered = next !== undefined && body.messages.at(-1)?.role !== "tool" && (body.tools ?? []).some((tool) => tool.function.name === next.name)
    if (!offered || next === undefined) return { text: "ok" }
    queue.shift()
    return { call: next }
  })
  const box = await Sandbox.create({
    pluginRoot,
    pluginOptions: { mcp: false, agy: false, reflection: false, dream: false },
    env: STUB_ENV,
    providers: { stub: stubProviderConfig(provider.baseURL, MODELS) },
  })
  try {
    await box.start(MODELS.map((model) => `stub/${model}`))
    const requests: Report["requests"] = {}
    const record = async (agent: string, model: string): Promise<void> => {
      const session = newSessionID()
      await box.run(session, "say ok", { model: `stub/${model}`, agent })
      const body = firstRequest(box, session)
      requests[`${agent} @ ${model}`] = {
        model: box.requestModels(session)[0] ?? "",
        system: segments(systemText(body)),
        tools: { count: body.tools?.length ?? 0, chars: JSON.stringify(body.tools ?? []).length },
      }
    }
    for (const model of MODELS) await record("sisyphus", model)
    for (const model of LANE_MODELS) for (const lane of LANES) await record(lane, model)

    const toolResults: Record<string, number> = {}
    const appended = async (name: string, call: StubCall): Promise<void> => {
      const session = newSessionID()
      queue.push(call)
      await box.run(session, "do it", { model: `stub/${MODELS[0]}` })
      const result = toolExchanges(box.requests(session)).find((exchange) => exchange.name === call.name)?.result ?? ""
      toolResults[name] = result.length - (result.split("\n")[0]?.length ?? 0)
    }
    await appended("comment-checker (one new comment)", { name: "write", args: { path: "src/commented.ts", content: "// Changed from X to Y to fix the bug\nexport const commented = 1\n" } })
    await appended("lsp (one type error)", { name: "write", args: { path: "src/broken.ts", content: 'export const broken: number = "text"\n' } })

    const userInjections: Record<string, number> = {}
    const injected = async (name: string, text: string): Promise<void> => {
      const session = newSessionID()
      await box.run(session, text, { model: `stub/${MODELS[0]}` })
      userInjections[name] = lastUserText(firstRequest(box, session)).length - text.length
    }
    await injected("ultrawork directive (first ulw turn)", "ulw say ok")
    await injected("ulw-plan mention (ultrawork directive + pointer)", "what is ulw-plan for")
    return { ref, requests, toolResults, userInjections }
  } finally {
    await box.dispose()
    await provider.stop()
  }
}

async function git(...args: string[]): Promise<string> {
  const proc = Bun.spawn(["git", ...args], { cwd: PLUGIN_ROOT, stdout: "pipe", stderr: "pipe" })
  const [out, err, code] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited])
  if (code !== 0) throw new Error(`git ${args.join(" ")} failed: ${err}`)
  return out.trim()
}

async function measureRef(ref: string): Promise<Report> {
  const dir = await mkdtemp(join(tmpdir(), "omo-oc2-eval-"))
  const worktree = join(dir, "plugin")
  await git("worktree", "add", "--detach", worktree, ref)
  try {
    await symlink(join(PLUGIN_ROOT, "node_modules"), join(worktree, "node_modules"))
    return await measure(worktree, await git("rev-parse", "--short", ref))
  } finally {
    await git("worktree", "remove", "--force", worktree)
    await rm(dir, { recursive: true, force: true })
  }
}

function cell(head: number, base: number | undefined): string {
  if (base === undefined) return `${tokens(head)}`
  const delta = tokens(head) - tokens(base)
  return delta === 0 ? `${tokens(head)}` : `${tokens(head)} (${delta > 0 ? "+" : ""}${delta})`
}

function print(head: Report, base: Report | undefined): void {
  const columns = ["preset", "category", "skills", "web-research", "memory", "opencode-env", "total"]
  console.log(`\n## System per request, ~tokens (chars/4)${base === undefined ? "" : ` - ${head.ref} vs ${base.ref}`}\n`)
  console.log(`| request | ${columns.join(" | ")} | tools |`)
  console.log(`|---|${columns.map(() => "---:").join("|")}|---:|`)
  for (const [key, entry] of Object.entries(head.requests)) {
    const before = base?.requests[key]
    const model = entry.model.endsWith(key.split(" @ ")[1] ?? "") ? "" : ` [ran on ${entry.model}]`
    const cells = columns.map((column) => cell(entry.system[column] ?? 0, before === undefined ? undefined : (before.system[column] ?? 0)))
    console.log(`| ${key}${model} | ${cells.join(" | ")} | ${entry.tools.count} / ${cell(entry.tools.chars, before?.tools.chars)} |`)
  }
  for (const [title, field] of [["Text hooks append to a tool result", "toolResults"], ["Text appended to the user message", "userInjections"]] as const) {
    console.log(`\n## ${title}, ~tokens\n`)
    console.log("| case | ~tokens |\n|---|---:|")
    for (const [name, chars] of Object.entries(head[field])) console.log(`| ${name} | ${cell(chars, base?.[field][name])} |`)
  }
}

const args = process.argv.slice(2)
const option = (name: string): string | undefined => {
  const at = args.indexOf(name)
  return at === -1 ? undefined : args[at + 1]
}
const baseRef = option("--base")
const out = option("--out")
const head = await measure(PLUGIN_ROOT, `${await git("rev-parse", "--short", "HEAD")}${(await git("status", "--porcelain")) === "" ? "" : "+dirty"}`)
const base = baseRef === undefined ? undefined : await measureRef(baseRef)
print(head, base)
if (out !== undefined) await Bun.write(out, `${JSON.stringify({ head, base }, null, 2)}\n`)
