import { expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { resolveSenpiCommentCheckerBinary } from "../../src/omo/core.generated.js"
import { PLUGIN_ROOT, Sandbox, newSessionID } from "./harness.ts"
import { STUB_ENV, startStubProvider, stubProviderConfig, type StubCall } from "./stub-provider.ts"

const existingChecker = resolveSenpiCommentCheckerBinary()
const checkers = existingChecker === null ? ["fixture"] as const : ["fixture", "installed"] as const
const model = "claude-opus-5-5"

test.each(checkers)("%s checker reports only fresh comment findings across model steps in a turn", async (checker) => {
  const path = "src/commented.ts"
  const first = "// first finding"
  const second = "// second finding"
  const initial = `${first}\nexport const value = 1\n`
  const changed = `${first}\nexport const value = 2\n`
  const edited = "// added by the edit"
  const expanded = `${second}\n${changed}${first}\n`
  const queue: StubCall[] = [
    ...[initial, initial, changed, `${second}\n${changed}`, expanded]
      .map((content) => ({ name: "write", args: { path, content } })),
    { name: "edit", args: { path, oldString: changed, newString: `${changed}${edited}\n` } },
    { name: "write", args: { path, content: `${second}\n${changed}${edited}\n${first}\n` } },
  ]
  const provider = startStubProvider((body) => {
    const next = queue[0]
    if (next !== undefined && body.tools?.some((tool) => tool.function.name === next.name)) {
      queue.shift()
      return { call: next }
    }
    return { text: "done" }
  })
  let box: Sandbox | undefined
  try {
    box = await Sandbox.create({
      pluginOptions: { mcp: false, memory: false, lspDiagnostics: false },
      env: STUB_ENV,
      ...(checker === "fixture" ? { commentChecker: "fixture" } : {}),
      providers: { stub: stubProviderConfig(provider.baseURL, [model]) },
    })
    await box.start([`stub/${model}`])
    const session = newSessionID()
    await box.run(session, "write and edit the file", { model: `stub/${model}` })

    const findings = () => box?.exchanges(session).map(({ result }) =>
      [...(result ?? "").matchAll(/<comment line-number="\d+">([^<]*)<\/comment>/g)].map((match) => match[1]),
    )
    expect(findings()).toEqual([[first], [], [], [second], [first], [edited], []])

    queue.push({ name: "write", args: { path, content: initial } })
    await box.run(session, "write another version", { model: `stub/${model}` })
    expect(findings()?.at(-1)).toEqual([first])
  } finally {
    await box?.dispose()
    await provider.stop()
  }
}, 120_000)

test("an unavailable checker tries to download at most once and only with explicit opt-in", async () => {
  const cache = await mkdtemp(join(tmpdir(), "omo-checker-policy-"))
  try {
    const proc = Bun.spawn([process.execPath, "-e", `
      import { mock } from "bun:test"
      import { registerCommentChecker } from "./src/hooks/comment-checker.ts"
      import { resolveSenpiCommentCheckerBinary } from "./src/omo/core.generated.js"
      mock.module("@code-yeongyu/comment-checker", () => ({ getBinaryPath: () => process.env.XDG_CACHE_HOME + "/not-installed" }))
      if (resolveSenpiCommentCheckerBinary() !== null) throw new Error("Expected isolated binary discovery")

      let attempts = 0
      globalThis.fetch = async () => {
        attempts++
        return new Response(null, { status: 503 })
      }

      const counts = []
      for (const options of [{}, { commentCheckerDownload: false }, { commentCheckerDownload: "true" }, { commentCheckerDownload: true }]) {
        let after
        await registerCommentChecker({
          options,
          location: { directory: process.cwd() },
          session: { hook: async () => {} },
          tool: { hook: async (name, handler) => { if (name === "execute.after") after = handler } },
        })
        const before = attempts
        for (const path of ["one.ts", "two.ts"]) {
          await after({
            sessionID: "test", tool: "write", status: "completed",
            input: { path, content: "// a comment\\n" }, result: { content: "" },
          })
        }
        counts.push(attempts - before)
      }
      console.log(JSON.stringify(counts))
    `], {
      cwd: PLUGIN_ROOT,
      env: { ...process.env, OMO_COMMENT_CHECKER_BIN: "", PATH: "", XDG_CACHE_HOME: cache, LOCALAPPDATA: cache },
      stdout: "pipe",
      stderr: "pipe",
    })
    const [exit, stdout, stderr] = await Promise.all([proc.exited, new Response(proc.stdout).text(), new Response(proc.stderr).text()])
    expect({ exit, counts: stdout.trim().split("\n").at(-1), error: exit === 0 ? "" : stderr }).toEqual({
      exit: 0,
      counts: "[0,0,0,1]",
      error: "",
    })
  } finally {
    await rm(cache, { recursive: true, force: true })
  }
})
