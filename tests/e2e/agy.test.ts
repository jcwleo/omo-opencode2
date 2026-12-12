import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { mkdir, mkdtemp, rm, symlink } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { categoryAppendFor } from "../../src/agents/index.ts"
import { WORKER_BOUNDARIES } from "../../src/prompts/lightweight.ts"
import routing from "../../src/agents/routing.generated.json"
import { PLUGIN_ROOT, Sandbox, lastUserText, newSessionID, textOf, toolExchanges, toolNames, waitFor } from "./harness.ts"
import { STUB_ENV, startStubProvider, stubProviderConfig, type StubCall } from "./stub-provider.ts"

// The agy tool and agy-routed subagents run against tests/e2e/fake-agy, an ACP stand-in put first on PATH, while a
// scripted provider makes the main agent call agy or subagent with the input each test queues.
setDefaultTimeout(120_000)

const MODEL = "stub/agy-stub"
const ROUTED = "omo/visual-engineering"
const ROUTED_MODEL = routing.categories[ROUTED].chain[0]?.model ?? ""
const DENIED_ROUTE = "omo/artistry"
const OVERRIDDEN = "omo/writing"
const UNSTARTABLE = "omo/ultrabrain"
const QA = "omo/qa-executor"
const queue: StubCall[] = []
const reports = new EventTarget()
const provider = startStubProvider((body) => {
  const text = lastUserText(body)
  if (text.includes("<background-result")) reports.dispatchEvent(new CustomEvent("report", { detail: text }))
  const next = queue[0]
  const offered = next !== undefined && body.messages.at(-1)?.role !== "tool" && (body.tools ?? []).some((tool) => tool.function.name === next.name)
  if (!offered || next === undefined) return { text: "ok" }
  queue.shift()
  return { call: next }
})

let box: Sandbox
let logDir: string

beforeAll(async () => {
  logDir = await mkdtemp(join(tmpdir(), "omo-oc2-agy-"))
  box = await Sandbox.create({
    pluginOptions: { mcp: false, models: { [DENIED_ROUTE]: "agy/gemini-4-neon-low", [OVERRIDDEN]: MODEL, [UNSTARTABLE]: "agy/bogus-model", [QA]: "agy/gemini-4-neon-low", "omo/quick": MODEL } },
    env: { ...STUB_ENV, PATH: `${join(PLUGIN_ROOT, "tests/e2e/fake-agy")}:${process.env.PATH ?? ""}`, FAKE_AGY_LOG: join(logDir, "fake-agy.jsonl") },
    providers: { stub: stubProviderConfig(provider.baseURL, ["agy-stub"]) },
    config: {
      permissions: ["*blocked.txt", "*/absolute-denied.txt"].map((resource) => ({ action: "edit", resource, effect: "deny" })),
      agents: {
        [ROUTED]: { permissions: [{ action: "edit", resource: "*routed-only.txt", effect: "deny" }] },
        [QA]: { permissions: [{ action: "read", resource: "src/index.ts", effect: "deny" }] },
        sisyphus: { permissions: [{ action: "subagent", resource: DENIED_ROUTE, effect: "deny" }] },
      },
    },
  })
  await box.start([MODEL])
}, 120_000)

afterAll(async () => {
  await box?.dispose()
  await provider.stop()
  await rm(logDir, { recursive: true, force: true })
})

async function call(name: string, args: Record<string, unknown>): Promise<string> {
  const session = newSessionID()
  queue.push({ name, args: { description: "fake agy task", ...args } })
  await box.run(session, "delegate it", { model: MODEL })
  return session
}

function result(session: string, tool: string): string {
  return toolExchanges(box.requests(session)).find((exchange) => exchange.name === tool)?.result ?? ""
}

function notice(session: string, opening: string, reply: string): Promise<string> {
  return waitFor(
    `a ${opening} notice carrying "${reply}"`,
    () => box.requests(session).flatMap((body) => body.messages.map((message) => textOf(message.content))).find((text) => text.includes(opening) && text.includes(reply)),
    60_000,
  )
}

function fakeReceived(method: string): Record<string, unknown>[] {
  const log = join(logDir, "fake-agy.jsonl")
  if (!existsSync(log)) return []
  return readFileSync(log, "utf8")
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => JSON.parse(line) as { method?: string; params?: Record<string, unknown> })
    .filter((message) => message.method === method)
    .map((message) => message.params ?? {})
}

describe("agy tool over ACP (fake agy, scripted provider)", () => {
  test.each(["omo/quick", "omo/standard", "omo/deep", "omo/architect"])("%s cannot re-delegate through the direct agy tool", async (agent) => {
    const session = newSessionID()
    await box.run(session, "check tools", { agent, model: MODEL })
    const tools = toolNames(box.lastRequest(session))
    expect(tools).not.toContain("agy")
    expect(tools.includes("subagent")).toBe(agent === "omo/standard" || agent === "omo/deep")
  })

  test("the call returns its session at once and the report wakes the parent session", async () => {
    const session = await call("agy", { prompt: "hello from the parent" })
    const sessionID = /fake-[0-9a-f-]+/.exec(result(session, "agy"))?.[0]
    expect(sessionID).toBeDefined()
    expect(await notice(session, "<agy sessionID=", "received: hello from the parent")).toContain(`sessionID="${sessionID}"`)
  })

  test.each(["blocked.txt", "absolute-denied.txt"])("the calling agent's deny rule prevents writing %s", async (path) => {
    const session = await call("agy", { prompt: `WRITE ${path}` })
    expect(await notice(session, "<agy sessionID=", path)).toContain(`write to ${path} was denied`)
    expect(box.file(path)).toBeUndefined()
  })

  test("an edit the rules allow is approved and written", async () => {
    const session = await call("agy", { prompt: "WRITE allowed.txt" })
    await notice(session, "<agy sessionID=", "wrote allowed.txt")
    expect(box.file("allowed.txt")).toBe("written by fake agy\n")
  })

  test("a follow-up with a sessionID resumes that session on the requested model", async () => {
    const session = await call("agy", { prompt: "and again", sessionID: "fake-earlier", model: "gemini-4-neon-low" })
    await notice(session, "<agy sessionID=", "received: and again")
    expect(fakeReceived("session/resume").map((params) => params.sessionId)).toContain("fake-earlier")
    expect(fakeReceived("session/set_config_option")).toContainEqual({ sessionId: "fake-earlier", configId: "model", value: "gemini-4-neon-low" })
  })

  test("agy runs in the plugin's own Gemini directory, away from the user's agy plugins and settings", async () => {
    const session = await call("agy", { prompt: "which directory" })
    await notice(session, "<agy sessionID=", "received: which directory")
    const launches = readFileSync(join(logDir, "fake-agy.jsonl"), "utf8")
      .split("\n")
      .filter((line) => line.startsWith('{"argv"'))
      .map((line) => (JSON.parse(line) as { argv: string[] }).argv)
    expect(launches.at(-1)).toEqual(["acp", "--gemini-dir", join(box.root, "xdg/data/omo-opencode2/agy")])
  })

  test("a model agy does not know fails the call itself", async () => {
    const session = await call("agy", { prompt: "never runs", model: "bogus-model" })
    expect(result(session, "agy")).toContain("Unknown model ID: bogus-model")
  })
})

function nativeChild(session: string): Promise<boolean> {
  const child = /ses_[0-9A-Za-z]+/.exec(result(session, "subagent"))?.[0] ?? ""
  return waitFor(`the native child ${child} to call its OpenCode model`, () => (box.requests(child).length > 0 ? true : undefined), 60_000)
}

const childOf = (session: string): string => (JSON.parse(result(session, "subagent")) as { sessionID: string }).sessionID

type AgyRecord = { readonly state?: string; readonly model?: string; readonly agySessionID?: string; readonly rounds?: readonly { readonly task?: string; readonly reply?: string; readonly error?: string }[] }

async function agyRecord(child: string): Promise<AgyRecord> {
  return (await box.api<{ data: { metadata?: AgyRecord } }>("session.get", { sessionID: child })).data.metadata ?? {}
}

describe("omo subagents routed to agy by a leading agy rung or models: agy/<id>", () => {
  test("QA can edit evidence through ACP but cannot edit other paths", async () => {
    const evidence = ".omo/evidence"
    await mkdir(join(box.project, evidence))
    await symlink(box.root, join(box.project, evidence, "outside"), "dir")

    const allowed = await call("subagent", { agent: QA, prompt: `WRITE ${evidence}/result.txt` })
    expect(await notice(allowed, "<background-result", `${evidence}/result.txt`)).toContain(`wrote ${evidence}/result.txt`)
    expect(box.file(`${evidence}/result.txt`)).toBe("written by fake agy\n")

    for (const path of ["qa-other.txt", `${evidence}/../qa-other.txt`, `${evidence}/outside/qa-outside.txt`, join(box.root, "qa-external.txt")]) {
      const denied = await call("subagent", { agent: QA, prompt: `WRITE ${path}` })
      expect(await notice(denied, "<background-result", path)).toContain(`write to ${path} was denied`)
    }
    expect(["home/project/qa-other.txt", "home/project/.omo/qa-other.txt", "qa-outside.txt", "qa-external.txt"].filter((path) => existsSync(join(box.root, path)))).toEqual([])
  })

  test("an ACP read observes the routed agent's workspace-relative deny rule", async () => {
    const denied = await call("subagent", { agent: QA, prompt: "READ src/index.ts" })
    expect(await notice(denied, "<background-result", "src/index.ts")).toContain("read of src/index.ts was denied")
  })

  test.each([["cancelled", "cancelled"], ["max_tokens", "interrupted"], ["unknown", "interrupted"], ["refusal", "failed"]])("records and delivers an abnormal stop: %s", async (reason, state) => {
    const prompt = `STOP ${reason}`
    const report = Promise.withResolvers<string>()
    const listener = (event: Event) => {
      if (event instanceof CustomEvent && typeof event.detail === "string" && event.detail.includes(`received: ${prompt}`)) report.resolve(event.detail)
    }
    reports.addEventListener("report", listener)
    try {
      const child = childOf(await call("subagent", { agent: ROUTED, prompt }))
      expect(await report.promise).toContain(`sessionID="${child}" state="${state}"`)
      expect(await agyRecord(child)).toMatchObject({ state, rounds: [{ task: prompt, stopReason: reason, state }] })
    } finally {
      reports.removeEventListener("report", listener)
    }
  }, 30_000)

  test("a routed subagent runs on agy behind a child session and reports like a native subagent", async () => {
    const session = await call("subagent", { agent: ROUTED, prompt: "draw a button" })
    const output = JSON.parse(result(session, "subagent")) as { sessionID: string; status: string }
    expect(output.status).toBe("running")
    expect(await notice(session, `<background-result kind="subagent" sessionID="${output.sessionID}" state="completed"`, "received: draw a button")).toBeDefined()
    expect(box.requests(output.sessionID)).toEqual([])
  })

  test("the child records agy's run in its metadata and leaves nothing undelivered in its inbox", async () => {
    const signal = join(logDir, `go-${crypto.randomUUID()}`)
    const session = await call("subagent", { agent: ROUTED, prompt: `WAIT ${signal}` })
    const child = childOf(session)
    expect(await agyRecord(child)).toMatchObject({ state: "running", model: ROUTED_MODEL, rounds: [{ task: `WAIT ${signal}` }] })
    writeFileSync(signal, "")
    await notice(session, `<background-result kind="subagent" sessionID="${child}" state="completed"`, `received: WAIT ${signal}`)
    const done = await agyRecord(child)
    expect(done.state).toBe("completed")
    expect(done.rounds?.at(-1)?.reply).toContain(`received: WAIT ${signal}`)
    expect((await box.api<{ data: unknown[] }>("session.inbox.list", { sessionID: child })).data).toEqual([])
  })

  test("a turn agy fails is reported as failed to the parent and in the child's metadata", async () => {
    const session = await call("subagent", { agent: ROUTED, prompt: "FAIL this turn" })
    const child = childOf(session)
    await notice(session, `<background-result kind="subagent" sessionID="${child}" state="failed"`, "fake agy failed the turn")
    const failed = await agyRecord(child)
    expect(failed.state).toBe("failed")
    expect(failed.rounds?.at(-1)?.error).toContain("fake agy failed the turn")
  })

  test("the routed agent's model and category prompt reach agy", async () => {
    const sessionsBefore = fakeReceived("session/new").length
    const session = await call("subagent", { agent: ROUTED, prompt: "style a card" })
    await notice(session, "<background-result", "received: style a card")
    const created = fakeReceived("session/new").slice(sessionsBefore)
    expect(created.map((params) => (params._meta as { antigravity?: { systemPrompt?: { append?: string } } } | undefined)?.antigravity?.systemPrompt?.append)).toEqual([`${categoryAppendFor(ROUTED, ROUTED_MODEL)}\n\n${WORKER_BOUNDARIES}`])
    expect(fakeReceived("session/set_config_option").map((params) => params.value)).toContain(ROUTED_MODEL)
  })

  test("agy's edits are judged by the routed agent's own rules, not the caller's", async () => {
    const session = await call("subagent", { agent: ROUTED, prompt: "WRITE routed-only.txt" })
    await notice(session, "<background-result", "write to routed-only.txt was denied")
    expect(box.file("routed-only.txt")).toBeUndefined()
  })

  test("a follow-up with the child sessionID resumes the same Antigravity conversation", async () => {
    const first = await call("subagent", { agent: ROUTED, prompt: "first round" })
    const child = (JSON.parse(result(first, "subagent")) as { sessionID: string }).sessionID
    const agySession = /fake agy (fake-[0-9a-f-]+) received: first round/.exec(await notice(first, "<background-result", "received: first round"))?.[1]
    const second = await call("subagent", { agent: ROUTED, prompt: "second round", sessionID: child })
    await notice(second, `<background-result kind="subagent" sessionID="${child}"`, "received: second round")
    expect(fakeReceived("session/resume").map((params) => params.sessionId)).toContain(agySession)
    expect((await agyRecord(child)).rounds?.map((round) => round.task)).toEqual(["first round", "second round"])
    await box.writeProjectFile(`.expired-${agySession}`, "")
    const failed = await call("subagent", { agent: ROUTED, prompt: "third round", sessionID: child })
    expect(result(failed, "subagent")).toContain(`Failed to read session ${agySession}`)
    const record = await agyRecord(child)
    expect(record.state).toBe("failed")
    expect(record.rounds?.map((round) => round.task)).toEqual(["first round", "second round", "third round"])
    expect(record.rounds?.at(-1)?.error).toContain(`Failed to read session ${agySession}`)
  })

  test("the caller's subagent rules still block a routed agent", async () => {
    const sessionsBefore = fakeReceived("session/new").length
    const session = await call("subagent", { agent: DENIED_ROUTE, prompt: "never runs" })
    expect(result(session, "subagent")).toContain("permission.rejected")
    expect(fakeReceived("session/new").length).toBe(sessionsBefore)
  })

  test("an agent without an agy route still runs as a native OpenCode subagent", async () => {
    const sessionsBefore = fakeReceived("session/new").length
    const session = await call("subagent", { agent: "omo/quick", prompt: "native work" })
    await nativeChild(session)
    expect(fakeReceived("session/new").length).toBe(sessionsBefore)
  })

  test("a models value beats an agy rung that leads the agent's chain", async () => {
    expect(routing.categories[OVERRIDDEN].chain[0]?.providers).toEqual(["agy"])
    const sessionsBefore = fakeReceived("session/new").length
    const session = await call("subagent", { agent: OVERRIDDEN, prompt: "native writing" })
    await nativeChild(session)
    expect(fakeReceived("session/new").length).toBe(sessionsBefore)
  })

  test("a new call agy cannot start runs on the agent's OpenCode chain instead", async () => {
    const session = await call("subagent", { agent: UNSTARTABLE, prompt: "fall back" })
    await nativeChild(session)
    expect(fakeReceived("session/set_config_option").map((params) => params.value)).toContain("bogus-model")
  })
})
