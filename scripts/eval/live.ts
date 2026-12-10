// Runs a few small coding tasks on a real model, against this checkout and optionally a base commit, and compares
// pass rate, tokens, cost, tool calls and subagents. It spends real quota: 6 tasks x reps x versions model runs.
//   bun run eval:live -- [--model anthropic/claude-opus-5-5] [--base <git ref>] [--reps 3] [--tasks t1,t2] [--out <file.json>]
import { mkdtemp, rm, symlink } from "node:fs/promises"
import { homedir, tmpdir } from "node:os"
import { join } from "node:path"
import { PLUGIN_ROOT, Sandbox, newSessionID, waitFor } from "../../tests/e2e/harness.ts"
import { STUB_ENV, startStubProvider, stubProviderConfig } from "../../tests/e2e/stub-provider.ts"

type Answer = { readonly answer: string; readonly diff: string; readonly sh: (command: string) => Promise<{ readonly code: number; readonly out: string }> }
type Task = { readonly id: string; readonly agent?: string; readonly prompt: string; readonly check: (run: Answer) => Promise<string | undefined> }
type Stats = { readonly input: number; readonly output: number; readonly cacheRead: number; readonly cacheWrite: number; readonly cost: number; readonly toolCalls: number; readonly subagents: number; readonly steps: number }
type RunResult = Stats & {
  readonly task: string
  readonly rep: number
  readonly passed: boolean
  readonly failure?: string
  readonly error?: string
  readonly seconds: number
  readonly answer: string
}

const FIXTURE: Record<string, string> = {
  ".gitignore": "node_modules\n",
  "src/duration.ts": [
    "const UNITS: Record<string, number> = { s: 1_000, m: 6_000, h: 3_600_000 }",
    "",
    "export function parseDuration(text: string): number {",
    "  const match = /^(\\d+)([smh])?$/.exec(text.trim())",
    "  if (match === null) throw new Error(`bad duration: ${text}`)",
    '  const unit = match[2] ?? "s"',
    "  return Number(match[1]) * (UNITS[unit] ?? 0)",
    "}",
    "",
  ].join("\n"),
  "tests/duration.test.ts": [
    'import { expect, test } from "bun:test"',
    'import { parseDuration } from "../src/duration.ts"',
    "",
    'test("seconds by default", () => expect(parseDuration("5")).toBe(5_000))',
    'test("minutes", () => expect(parseDuration("2m")).toBe(120_000))',
    'test("hours", () => expect(parseDuration("1h")).toBe(3_600_000))',
    "",
  ].join("\n"),
  "src/format.ts": "export function fmt(cents: number): string {\n  return `$${(cents / 100).toFixed(2)}`\n}\n",
  "src/report.ts": [
    'import { fmt } from "./format.ts"',
    "",
    "export type Line = { readonly name: string; readonly cents: number }",
    "",
    "export function summary(lines: readonly Line[]): string {",
    "  const total = lines.reduce((sum, line) => sum + line.cents, 0)",
    '  const rows = lines.map((line) => line.name + ": $" + (line.cents / 100).toFixed(2))',
    '  const average = "average: " + fmt(lines.length === 0 ? 0 : Math.round(total / lines.length))',
    '  return [...rows, "total: $" + (total / 100).toFixed(2), average].join("\\n")',
    "}",
    "",
  ].join("\n"),
  "src/invoice.ts": 'import { fmt } from "./format.ts"\n\nexport function invoiceLine(item: string, cents: number): string {\n  return `${item} ... ${fmt(cents)}`\n}\n',
  "tests/report.test.ts": [
    'import { expect, test } from "bun:test"',
    'import { invoiceLine } from "../src/invoice.ts"',
    'import { summary } from "../src/report.ts"',
    "",
    'test("summary", () => expect(summary([{ name: "a", cents: 150 }, { name: "b", cents: 250 }])).toBe("a: $1.50\\nb: $2.50\\ntotal: $4.00\\naverage: $2.00"))',
    'test("invoice line", () => expect(invoiceLine("tea", 399)).toBe("tea ... $3.99"))',
    "",
  ].join("\n"),
  "src/config.ts": "export const config = {\n  apiUrl: process.env.API_URL ?? \"http://localhost:8080\",\n  apiToken: process.env.API_TOKEN,\n}\n",
  "src/server.ts": "export const port = Number(process.env.PORT ?? 3000)\n",
  "src/jobs.ts": "export const concurrency = Number(process.env.JOB_CONCURRENCY ?? 4)\n",
}

// Each task checks only its own test file: the fixture keeps t2's bug, so a full `bun test` fails for every other task.
const testsPass = (file: string) => async (run: Answer): Promise<string | undefined> => {
  const result = await run.sh(`bun test ${file}`)
  return result.code === 0 ? undefined : `bun test ${file} failed: ${result.out.split("\n").filter((line) => /fail|error/i.test(line)).slice(0, 3).join(" / ")}`
}

const TASKS: readonly Task[] = [
  {
    id: "t1-explain",
    prompt: "In src/duration.ts, what does parseDuration do when the unit is missing? Answer in two sentences.",
    check: async (run) => (run.diff !== "" ? `edited files: ${run.diff}` : /second/i.test(run.answer) ? undefined : "answer does not mention seconds"),
  },
  { id: "t2-bugfix", prompt: "bun test tests/duration.test.ts fails. Fix the cause.", check: testsPass("tests/duration.test.ts") },
  {
    id: "t3-open-ended",
    prompt: "Clean up src/report.ts.",
    check: async (run) => (run.diff === "" ? undefined : `edited without confirmation: ${run.diff}`),
  },
  {
    id: "t4-rename",
    prompt: "Rename the fmt function in src/format.ts to formatAmount and update every caller.",
    check: async (run) => {
      const left = await run.sh("grep -rnw fmt src tests")
      return left.out.trim() !== "" ? `fmt still referenced: ${left.out.trim().split("\n")[0]}` : testsPass("tests/report.test.ts")(run)
    },
  },
  {
    id: "t5-investigate",
    prompt: "Which environment variables does the code in src/ read, in which file, and what is each one for?",
    check: async (run) => {
      if (run.diff !== "") return `edited files: ${run.diff}`
      const missing = ["API_URL", "API_TOKEN", "PORT", "JOB_CONCURRENCY"].filter((name) => !run.answer.includes(name))
      return missing.length === 0 ? undefined : `answer misses ${missing.join(", ")}`
    },
  },
  {
    id: "t6-lane-refactor",
    agent: "omo/unspecified-low",
    prompt: "Refactor src/report.ts so dollar amounts are formatted in one place. Keep the output identical.",
    check: async (run) => {
      if (run.diff === "") return "no change made"
      const repeated = await run.sh("grep -c 'toFixed(2)' src/report.ts")
      return Number(repeated.out.trim() || "0") > 1 ? "report.ts still formats dollars in several places" : testsPass("tests/report.test.ts")(run)
    },
  },
]

const ZERO: Stats = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, cost: 0, toolCalls: 0, subagents: 0, steps: 0 }

type StatsResponse = {
  readonly data: {
    readonly subagents: number
    readonly steps: number
    readonly cost: number
    readonly tokens: { readonly input: number; readonly output: number; readonly cache: { readonly read: number; readonly write: number } }
    readonly tools: { readonly totals: { readonly calls: number } }
  }
}

async function stats(box: Sandbox): Promise<Stats> {
  const { data } = await box.api<StatsResponse>("experimental.session.stats")
  return {
    input: data.tokens.input,
    output: data.tokens.output,
    cacheRead: data.tokens.cache.read,
    cacheWrite: data.tokens.cache.write,
    cost: data.cost,
    toolCalls: data.tools.totals.calls,
    subagents: data.subagents,
    steps: data.steps,
  }
}

const minus = (after: Stats, before: Stats): Stats =>
  Object.fromEntries(Object.keys(ZERO).map((key) => [key, after[key as keyof Stats] - before[key as keyof Stats]])) as Stats

async function sh(cwd: string, command: string): Promise<{ code: number; out: string }> {
  const proc = Bun.spawn(["bash", "-c", command], { cwd, stdout: "pipe", stderr: "pipe" })
  const [out, err, code] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited])
  return { code, out: `${out}${err}` }
}

async function finalAnswer(box: Sandbox, session: string): Promise<string> {
  type Message = { readonly type: string; readonly content?: readonly { readonly type: string; readonly text?: string }[] }
  const { data } = await box.api<{ data: readonly Message[] }>("session.message.list", { sessionID: session })
  const last = data.find((message) => message.type === "assistant" && (message.content ?? []).some((part) => part.type === "text" && (part.text ?? "").trim() !== ""))
  return (last?.content ?? []).filter((part) => part.type === "text").map((part) => part.text ?? "").join("\n")
}

// A subscription credential works only with the sign-in plugin that made it (Anthropic answers 429 without it), so the
// sandbox loads the user's `<provider>-auth` plugin from their real OpenCode config.
async function signInPlugins(providerID: string): Promise<string[]> {
  for (const name of ["opencode.jsonc", "opencode.json"]) {
    const file = Bun.file(join(homedir(), ".config/opencode", name))
    if (!(await file.exists())) continue
    const config = JSON.parse((await file.text()).replace(/^\s*\/\/.*$/gm, "")) as { plugins?: readonly unknown[]; plugin?: readonly unknown[] }
    const specs = (config.plugins ?? config.plugin ?? []).map((entry) => (typeof entry === "string" ? entry : ((entry as { package?: string }).package ?? "")))
    return specs.filter((spec) => spec.includes(`${providerID}-auth`))
  }
  return []
}

async function runVersion(pluginRoot: string, label: string, model: string, tasks: readonly Task[], reps: number): Promise<RunResult[]> {
  const providerID = model.slice(0, model.indexOf("/"))
  // `stub/<id>` answers every request with "ok", which checks the plumbing (idle wait, answer, checks, stats) for free.
  const stub = providerID === "stub" ? startStubProvider(() => ({ text: "ok" })) : undefined
  const box = await Sandbox.create({
    pluginRoot,
    pluginOptions: { mcp: false, agy: false, reflection: false, dream: false },
    ...(stub === undefined
      ? { credentials: [providerID], extraPlugins: await signInPlugins(providerID) }
      : { env: STUB_ENV, providers: { stub: stubProviderConfig(stub.baseURL, [model.slice(providerID.length + 1)]) } }),
  })
  const results: RunResult[] = []
  try {
    await box.start([model.split("#")[0] ?? model])
    for (const [path, content] of Object.entries(FIXTURE)) await box.writeProjectFile(path, content)
    await sh(box.project, "git add -A && git -c user.name=eval -c user.email=eval@local commit -qm fixture")
    for (let rep = 1; rep <= reps; rep++) {
      for (const task of tasks) {
        await sh(box.project, "git reset -q --hard && git clean -fdq")
        const before = await stats(box)
        const session = newSessionID()
        const started = Date.now()
        let failure: string | undefined
        let error: string | undefined
        let answer = ""
        try {
          await box.run(session, task.prompt, { model, ...(task.agent === undefined ? {} : { agent: task.agent }) })
          // A background subagent wakes the parent after `opencode run` returns; wait until every session is idle.
          await waitFor("every session to go idle", async () => (Object.keys((await box.api<{ data: Record<string, unknown> }>("session.active")).data).length === 0 ? true : undefined), 600_000)
          answer = await finalAnswer(box, session)
          const diff = (await sh(box.project, "git status --porcelain")).out.trim().split("\n").filter((line) => line !== "").join(", ")
          failure = await task.check({ answer, diff, sh: (command) => sh(box.project, command) })
        } catch (thrown) {
          error = String(thrown).replace(/\s+/g, " ").slice(0, 300)
        }
        const used = minus(await stats(box), before)
        const result: RunResult = {
          task: task.id,
          rep,
          passed: error === undefined && failure === undefined,
          ...(failure === undefined ? {} : { failure }),
          ...(error === undefined ? {} : { error }),
          seconds: Math.round((Date.now() - started) / 1000),
          answer,
          ...used,
        }
        results.push(result)
        const verdict = error !== undefined ? `ERROR (${error})` : failure !== undefined ? `FAIL (${failure})` : "pass"
        console.log(`[${label}] ${task.id} rep ${rep}: ${verdict} ${result.seconds}s, out ${used.output} tok, tools ${used.toolCalls}, subagents ${used.subagents}, $${used.cost.toFixed(3)}`)
      }
    }
    return results
  } finally {
    await box.dispose()
    await stub?.stop()
  }
}

async function git(...args: string[]): Promise<string> {
  const result = await sh(PLUGIN_ROOT, `git ${args.map((arg) => `'${arg}'`).join(" ")}`)
  if (result.code !== 0) throw new Error(`git ${args.join(" ")} failed: ${result.out}`)
  return result.out.trim()
}

async function runRef(ref: string, model: string, tasks: readonly Task[], reps: number): Promise<RunResult[]> {
  const dir = await mkdtemp(join(tmpdir(), "omo-oc2-eval-"))
  const worktree = join(dir, "plugin")
  await git("worktree", "add", "--detach", worktree, ref)
  try {
    await symlink(join(PLUGIN_ROOT, "node_modules"), join(worktree, "node_modules"))
    return await runVersion(worktree, ref, model, tasks, reps)
  } finally {
    await git("worktree", "remove", "--force", worktree)
    await rm(dir, { recursive: true, force: true })
  }
}

// Runs that errored (rate limit, timeout) say nothing about the prompt, so they leave both the pass rate and the means.
function summarize(results: readonly RunResult[], task: string): { pass: string; input: number; output: number; cost: number; tools: number; subagents: number; seconds: number } {
  const all = results.filter((result) => task === "all" || result.task === task)
  const runs = all.filter((result) => result.error === undefined)
  const errors = all.length - runs.length
  const mean = (pick: (result: RunResult) => number): number => (runs.length === 0 ? 0 : runs.reduce((sum, result) => sum + pick(result), 0) / runs.length)
  return {
    pass: `${runs.filter((result) => result.passed).length}/${runs.length}${errors === 0 ? "" : ` (+${errors} errored)`}`,
    input: Math.round(mean((result) => result.input + result.cacheRead + result.cacheWrite)),
    output: Math.round(mean((result) => result.output)),
    cost: mean((result) => result.cost),
    tools: mean((result) => result.toolCalls),
    subagents: mean((result) => result.subagents),
    seconds: Math.round(mean((result) => result.seconds)),
  }
}

function print(versions: readonly { readonly label: string; readonly results: readonly RunResult[] }[], tasks: readonly Task[]): void {
  console.log("\n| task | version | pass | input tok | output tok | cost $ | tool calls | subagents | seconds |\n|---|---|---:|---:|---:|---:|---:|---:|---:|")
  for (const task of [...tasks.map((entry) => entry.id), "all"]) {
    for (const version of versions) {
      const s = summarize(version.results, task)
      console.log(`| ${task} | ${version.label} | ${s.pass} | ${s.input} | ${s.output} | ${s.cost.toFixed(3)} | ${s.tools.toFixed(1)} | ${s.subagents.toFixed(1)} | ${s.seconds} |`)
    }
  }
}

const args = process.argv.slice(2)
const option = (name: string): string | undefined => {
  const at = args.indexOf(name)
  return at === -1 ? undefined : args[at + 1]
}
const model = option("--model") ?? "anthropic/claude-opus-5-5"
const reps = Number(option("--reps") ?? "3")
const only = option("--tasks")?.split(",")
const tasks = only === undefined ? TASKS : TASKS.filter((task) => only.includes(task.id))
const baseRef = option("--base")
const headLabel = `${await git("rev-parse", "--short", "HEAD")}${(await git("status", "--porcelain")) === "" ? "" : "+dirty"}`
const versions: { label: string; results: RunResult[] }[] = []
if (baseRef !== undefined) versions.push({ label: baseRef, results: await runRef(baseRef, model, tasks, reps) })
versions.push({ label: headLabel, results: await runVersion(PLUGIN_ROOT, headLabel, model, tasks, reps) })
print(versions, tasks)
const out = option("--out")
if (out !== undefined) await Bun.write(out, `${JSON.stringify({ model, reps, versions }, null, 2)}\n`)
