import { afterAll, beforeAll, expect, test } from "bun:test"
import { clockReminder, persistentBudget } from "../../src/hooks/persistent.ts"
import { lastUserText, newSessionID, Sandbox, systemText, toolExchanges, toolNames, waitFor } from "./harness.ts"
import { startStubProvider, STUB_ENV, stubProviderConfig, type StubCall } from "./stub-provider.ts"

const model = "stub/gpt-6.3-astra"
const scripts = new Map<string, StubCall[]>()
const provider = startStubProvider((body) => {
  const user = lastUserText(body)
  const script = scripts.get(user)
  if (script) {
    const index = body.messages.findLastIndex((message) => message.role === "user")
    const call = script[toolExchanges([{ ...body, messages: body.messages.slice(index) }]).length]
    if (call && toolNames(body).includes(call.name)) return { call }
  }
  if (body.messages.at(-1)?.role === "user" && user === "clock") return { call: { name: "persistent_time", args: {} } }
  if (body.messages.at(-1)?.role === "user" && user.startsWith("watch-") && toolNames(body).includes("persistent_sleep")) {
    return { call: { name: "persistent_sleep", args: { seconds: user.includes("short") ? 1 : 90, next: "빌드 완료 여부 확인" } } }
  }
  return { text: "done" }
})
let box: Sandbox
beforeAll(async () => {
  box = await Sandbox.create({
    pluginOptions: { mcp: false, memory: false, agy: false },
    env: STUB_ENV, providers: { stub: stubProviderConfig(provider.baseURL, ["gpt-6.3-astra"]) },
  })
  await box.start([model])
}, 60_000)
afterAll(async () => {
  await box?.dispose()
  await provider.stop()
})

async function command(sessionID: string, text: string) {
  await box.api("session.command", { sessionID }, { name: "persistent", text })
}

async function notices(sessionID: string) {
  const { data } = await box.api<{ data: { type: string; payload: { description?: string; metadata?: { source?: string } } }[] }>("session.inbox.list", { sessionID })
  return data.filter((item) => item.type === "synthetic" && item.payload.metadata?.source === "omo-persistent").map((item) => item.payload.description)
}

async function scripted(id: string, calls: StubCall[]) {
  const name = crypto.randomUUID()
  scripts.set(name, calls)
  try {
    // Noninteractive `opencode run` cancels forms it can't answer.
    const before = box.probe().length
    await box.api("session.prompt", { sessionID: id }, { text: name })
    await waitFor("scripted turn", () => box.probe().slice(before).some((e) =>
      e.kind === "event" && e.sessionID === id && e.type === "session.execution.succeeded") ? true : undefined, 10_000)
  } finally {
    scripts.delete(name)
  }
}

async function pendingForms(sessionID: string) {
  const { data } = await box.api<{ data: { id: string; fields: { title: string }[] }[] }>("session.form.list", { sessionID })
  return data
}

test("an async question and interim answer leave the model free to work; a later reply returns once to the same session", async () => {
  const id = newSessionID()
  await box.run(id, "before", { model })
  await command(id, "on")
  await scripted(id, [
    { name: "persistent_question", args: { question: "어떤 색을 원하세요?" } },
    { name: "persistent_message", args: { message: "레이아웃 검증 완료" } },
    { name: "persistent_time", args: {} },
  ])
  expect(toolNames(box.lastRequest(id))).toContain("persistent_question")
  expect(box.exchanges(id).map((x) => x.name)).toEqual(["persistent_question", "persistent_message", "persistent_time"])
  const { data } = await box.api<{ data: { type: string; text?: string }[] }>("session.message.list", { sessionID: id })
  expect(data.filter((m) => m.type === "synthetic" && m.text === "레이아웃 검증 완료")).toHaveLength(1)
  const [form] = await pendingForms(id)
  if (!form) throw new Error("Missing pending form")
  expect(form.fields[0]?.title).toBe("어떤 색을 원하세요?")
  const before = box.requests(id).length
  await box.api("session.form.reply", { sessionID: id, formID: form.id }, { answer: { answer: "파란색" } })
  await waitFor("async answer", () => box.requests(id).length > before ? true : undefined, 5_000)
  expect(box.requests(id).slice(before).map(lastUserText)).toEqual([expect.stringContaining("파란색")])
  expect(await pendingForms(id)).toEqual([])
}, 20_000)

test("a reply wakes the same running turn; off cancels only the plugin's pending question", async () => {
  const id = newSessionID()
  await box.run(id, "before", { model })
  await command(id, "on")
  const ask = { name: "persistent_question", args: { question: "확인할 지역은?" } }
  await scripted(id, [ask, ask])
  const [form] = await pendingForms(id)
  if (!form) throw new Error("Missing pending question")
  expect(await pendingForms(id)).toHaveLength(1)
  await startWait(id)
  const before = box.probe().length
  await box.api("session.form.reply", { sessionID: id, formID: form.id }, { answer: { answer: "서울" } })
  await waitFor("answer to wake the wait", () => box.probe().slice(before).some((e) =>
    e.kind === "event" && e.sessionID === id && e.type === "session.execution.succeeded") ? true : undefined, 5_000)
  expect(lastUserText(box.lastRequest(id))).toContain("서울")
  expect(box.exchanges(id).at(-1)?.result).toContain("New input")
  await scripted(id, [ask])
  await box.api("session.form.create", { sessionID: id }, { title: "other", fields: [{ type: "string", key: "other", title: "unrelated" }] })
  expect(await pendingForms(id)).toHaveLength(2)
  await command(id, "off")
  expect((await pendingForms(id)).map((form) => form.fields[0]?.title)).toEqual(["unrelated"])
}, 30_000)

test("multiple outcomes retain independent criteria; unsupported completion cannot overwrite a checkpoint", async () => {
  const id = newSessionID()
  await box.run(id, "before", { model })
  await command(id, "on")
  await scripted(id, [
    { name: "persistent_update", args: { tasks: [
      { id: "a", status: "active", criterion: "a-build" },
      { id: "b", status: "active", criterion: "b-tests" },
    ] } },
    { name: "persistent_update", args: { tasks: [
      { id: "a", status: "done", evidence: "exit 0" },
      { id: "b", status: "blocked", evidence: "missing fixture" },
    ] } },
    { name: "persistent_update", args: { tasks: [
      { id: "a", status: "cancelled" },
      { id: "b", status: "done" },
    ] } },
  ])
  expect(box.exchanges(id).at(-1)?.result).toContain("Not saved")
  await command(id, "status")
  const status = (await notices(id)).at(-1)
  expect(status).toContain("[검증 완료] a: a-build — exit 0")
  expect(status).toContain("[차단] b: b-tests — missing fixture")
  await scripted(id, [{ name: "persistent_update", args: { tasks: [{ id: "b", status: "active" }] } }])
  await startWait(id)
  await box.api("session.interrupt", { sessionID: id }, { resume: false })
  await waitFor("the interrupted turn to be paused", async () => {
    await command(id, "status")
    return (await notices(id)).some((notice) => notice?.includes("[보류] b: b-tests")) ? true : undefined
  }, 5_000)
  const paused = (await notices(id)).at(-1)
  expect(paused).toContain("[검증 완료] a: a-build — exit 0")
  expect(paused).not.toContain("빌드 완료 여부 확인")
}, 30_000)

async function startWait(sessionID: string) {
  const before = box.probe().length
  await box.api("session.prompt", { sessionID }, { text: "watch-long" })
  await waitFor("the sleep call", () => box.probe().slice(before).some((entry) =>
    entry.kind === "event" && entry.sessionID === sessionID && entry.type === "session.tool.called") ? true : undefined, 5_000)
  await command(sessionID, "status")
  expect(await notices(sessionID)).toContainEqual(expect.stringContaining("빌드 완료 여부 확인"))
}

test("rolling horizon refreshes at 12 hours, once after a long gap, never beyond a user limit", () => {
  const hour = 3_600_000
  expect(persistentBudget(0, 12 * hour - 1, null).deadline).toBe(24 * hour)
  expect(persistentBudget(0, 12 * hour, null).deadline).toBe(36 * hour)
  expect(persistentBudget(0, 50 * hour, null)).toEqual({ anchor: 50 * hour, deadline: 74 * hour })
  expect(persistentBudget(0, 12 * hour, 18 * hour).deadline).toBe(18 * hour)
})

test("time reminders stay stable between intervals and advance on the next request", () => {
  expect(clockReminder(500, 60_499)).toBe(500)
  expect(clockReminder(500, 60_500)).toBe(60_500)
  expect(clockReminder(500, 180_000)).toBe(180_000)
})

test("the next step and milestones survive summary replacement and restart, but off clears them", async () => {
  const id = newSessionID()
  await box.run(id, "before", { model })
  await command(id, "on")
  await scripted(id, [
    { name: "persistent_update", args: { next: "확인-718", summary: "빌드-602", tasks: [{ id: "build", criterion: "build-criterion", status: "active" }] } },
    { name: "persistent_update", args: { summary: "빌드-602" } },
  ])
  await command(id, "status")
  const status = (await notices(id)).at(-1)
  expect(status).toContain("확인-718")
  expect(status?.match(/빌드-602/g)).toHaveLength(1)
  await box.compact(id)
  await box.stop()
  await box.start([model])
  await box.run(id, "resume", { model })
  const request = box.lastRequest(id)
  const checkpoint = request.messages.filter((message) => JSON.stringify(message).includes("<omo-persistent-checkpoint>"))
  expect(checkpoint).toHaveLength(1)
  expect(checkpoint[0]?.role).not.toBe("system")
  expect(JSON.stringify(checkpoint)).toContain("빌드-602")
  expect(JSON.stringify(checkpoint)).toContain("확인-718")
  expect(JSON.stringify(checkpoint)).toContain("build-criterion")
  expect(lastUserText(request)).toContain("resume")
  await command(id, "off")
  await command(id, "on")
  await box.run(id, "start over", { model })
  expect(JSON.stringify(box.lastRequest(id))).not.toContain("<omo-persistent-checkpoint>")
}, 90_000)

test("a timed session can read the actual clock without starting a second turn", async () => {
  const id = newSessionID()
  await box.run(id, "before", { model })
  const start = Date.now()
  await command(id, "30m")
  await box.run(id, "clock", { model })
  const result = JSON.parse(box.exchanges(id).find((x) => x.name === "persistent_time")?.result ?? "{}")
  expect(Date.parse(result.utc)).toBeGreaterThanOrEqual(start)
  expect(Date.parse(result.utc)).toBeLessThanOrEqual(Date.now())
  expect(result.remainingSeconds).toBeGreaterThan(1770)
  expect(result.remainingSeconds).toBeLessThanOrEqual(1800)
  expect(systemText(box.lastRequest(id))).toContain("<current_time>")
  expect(box.requests(id)).toHaveLength(3)
}, 20_000)

test("only opted-in sessions get the instructions and tool; status and invalid arguments never start a run", async () => {
  const id = newSessionID()
  await box.run(id, "before", { model })
  expect(toolNames(box.lastRequest(id))).not.toContain("persistent_sleep")
  await command(id, "")
  await command(id, "status")
  await command(id, "invalid")
  expect(await notices(id)).toEqual(["Persistent 켜짐", "Persistent 켜짐", expect.stringContaining("/persistent")])
  await box.run(id, "watch-short", { model })
  expect(box.requests(id)).toHaveLength(3)
  expect(systemText(box.lastRequest(id))).toContain("<omo-persistent>")
  expect(JSON.stringify(box.lastRequest(id).messages)).not.toContain("Persistent 켜짐")
  expect(box.exchanges(id).find((item) => item.name === "persistent_sleep")?.result).toContain("Wait completed")
  const other = newSessionID()
  await box.run(other, "unrelated", { model })
  expect(systemText(box.lastRequest(other))).not.toContain("<omo-persistent>")
  expect(toolNames(box.lastRequest(other)).filter((name) => name.startsWith("persistent_"))).toEqual([])
  await command(id, "")
  await box.run(id, "after", { model })
  expect(systemText(box.lastRequest(id))).not.toContain("<omo-persistent>")
  expect(toolNames(box.lastRequest(id)).filter((name) => name.startsWith("persistent_"))).toEqual([])
}, 45_000)

test("a timed mode survives a restart without starting work and steer wakes an active wait", async () => {
  const id = newSessionID()
  await box.run(id, "before", { model })
  await command(id, "6h")
  await box.stop()
  await box.start([model])
  await command(id, "status")
  const status = await notices(id)
  expect(status).toHaveLength(2)
  expect(status[0]).toContain("까지")
  expect(status[1]).toBe(status[0])
  expect(box.requests(id)).toHaveLength(1)
  try {
    await startWait(id)
    await box.api("session.prompt", { sessionID: id }, { text: "new direction", delivery: "steer" })
    await waitFor("the tool to return early", () => box.exchanges(id).some((item) => item.name === "persistent_sleep") ? true : undefined, 5_000)
    expect(box.exchanges(id).find((item) => item.name === "persistent_sleep")?.result).toContain("New input")
    expect(lastUserText(box.lastRequest(id))).toContain("new direction")
  } finally {
    await box.api("session.interrupt", { sessionID: id }, { resume: false })
  }
}, 75_000)

test("off releases an active wait and removes Persistent from the next model request", async () => {
  const id = newSessionID()
  await box.run(id, "before", { model })
  await command(id, "on")
  await startWait(id)
  await command(id, "off")
  await waitFor("the suspended step to finish", () => box.exchanges(id).length > 0 ? true : undefined, 5_000)
  expect(box.exchanges(id).at(-1)?.result).toContain("wait stopped")
  expect(systemText(box.lastRequest(id))).not.toContain("<omo-persistent>")
  expect(toolNames(box.lastRequest(id))).not.toContain("persistent_sleep")
}, 20_000)

test("interrupt cancels sleep without restarting the task", async () => {
  const id = newSessionID()
  await box.run(id, "before", { model })
  await command(id, "on")
  await startWait(id)
  await box.api("session.interrupt", { sessionID: id }, { resume: false })
  await waitFor("interrupt", () => box.probe().some((entry) =>
    entry.kind === "event" && entry.sessionID === id && entry.type === "session.execution.interrupted") ? true : undefined, 5_000)
  await box.run(id, "replacement", { model })
  expect(box.requests(id).map(lastUserText)).toEqual(["before", "watch-long", "replacement"])
}, 20_000)
