import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { resolveChain } from "../../src/agents/index.ts"
import { getPlanChecklist } from "../../src/omo/core.generated.js"
import { isUltraworkRequest, matchSkillPointers, ultraworkIntent } from "../../src/prompts/keywords.ts"
import { lightweightPrompt, WORKER_BOUNDARIES } from "../../src/prompts/lightweight.ts"
import { PLUGIN_ROOT, Sandbox, lastUserText, newSessionID, systemText, textOf, toolExchanges, toolNames } from "./harness.ts"
import { STUB_ENV, startStubProvider, stubProviderConfig, type StubCall } from "./stub-provider.ts"

// Exercise model-specific paths without consuming provider quota.
setDefaultTimeout(120_000)

const queue: StubCall[] = []
const browserCommand = Promise.withResolvers<string>()
const provider = startStubProvider((body) => {
  const user = lastUserText(body)
  if (user.includes("browser-command-probe")) browserCommand.resolve(user)
  const next = queue[0]
  const offered = next !== undefined && body.messages.at(-1)?.role !== "tool" && (body.tools ?? []).some((tool) => tool.function.name === next.name)
  if (!offered || next === undefined) return { text: "ok" }
  queue.shift()
  return { call: next }
})

function skillBody(id: string): string {
  return readFileSync(join(PLUGIN_ROOT, "skills", id, "SKILL.md"), "utf8").replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "")
}

function distinctiveLine(body: string, absentFrom: string): string {
  const line = body.split("\n").find((candidate) => candidate.trim().length >= 40 && !absentFrom.includes(candidate.trim()))
  if (line === undefined) throw new Error("no distinctive line in the skill body")
  return line.trim()
}

let box: Sandbox

beforeAll(async () => {
  const models = ["gpt-5.6-sol", "gpt-6-astra", "gpt-6.2-astra", "gpt-6.2-sol", "gpt-6.3-astra", "gpt-6.3-astra-fast", "claude-opus-5-5", "claude-opus-5.5", "claude-haiku-5-5", "kimi-for-coding-highspeed"]
  box = await Sandbox.create({ pluginOptions: { mcp: false }, env: STUB_ENV, providers: { stub: stubProviderConfig(provider.baseURL, models) } })
  await box.start(models.map((id) => `stub/${id}`))
}, 120_000)

afterAll(async () => {
  await box?.dispose()
  await provider.stop()
})

describe("model-specific prompts (scripted provider)", () => {
  test.each([
    ["quick", "claude-haiku-5-5", "Claude Code"],
    ["standard", "claude-haiku-5-5", "Claude Code"],
    ["deep", "gpt-6.2-astra", "Codex"],
    ["standard", "kimi-for-coding-highspeed", "omo"],
  ])("%s gets the worker preset on %s", async (agent, id, app) => {
    const session = newSessionID()
    await box.run(session, "check role", { agent: `omo/${agent}`, model: `stub/${id}` })
    const body = box.lastRequest(session)
    expect(systemText(body).startsWith(lightweightPrompt(app, "worker", new Set(toolNames(body))))).toBe(true)
  })

  test("the browser skill and slash command both deliver the plugin's own body", async () => {
    const session = newSessionID()
    const body = skillBody("browser").trim()
    queue.push({ name: "skill", args: { id: "omo-browser" } })
    await box.run(session, "load the browser workflow", { model: "stub/claude-opus-5-5" })
    expect(box.exchanges(session).find((entry) => entry.name === "skill")?.result).toContain(body)
    const timer = setTimeout(() => browserCommand.reject(new Error("missing command request")), 10_000)
    try {
      await box.api("session.command", { sessionID: session }, { name: "omo-browser", text: "browser-command-probe" })
      expect(await browserCommand.promise).toContain(body)
    } finally {
      clearTimeout(timer)
    }
  })

  test.each(["explore", "librarian", "architect", "gate-reviewer", "code-reviewer", "plan-consultant", "plan-reviewer"])("%s receives worker boundaries without product edit tools", async (role) => {
    const session = newSessionID()
    await box.run(session, "check role", { agent: `omo/${role}`, model: "stub/kimi-for-coding-highspeed" })
    const body = box.lastRequest(session)
    expect(systemText(body).split(WORKER_BOUNDARIES)).toHaveLength(2)
    for (const tool of ["patch", "edit", "write", "subagent", "agy"]) expect(toolNames(body)).not.toContain(tool)
  })

  test("QA can write an evidence artifact but not change the product", async () => {
    for (const path of [".omo/evidence/qa.txt", "src/unassigned.txt"]) {
      const session = newSessionID()
      queue.push({ name: "patch", args: { patchText: `*** Begin Patch\n*** Add File: ${path}\n+probe\n*** End Patch` } })
      await box.run(session, "check evidence scope", { agent: "omo/qa-executor", model: "stub/gpt-6.3-astra" })
      const result = box.exchanges(session).find((exchange) => exchange.name === "patch")?.result
      if (path.startsWith("src/")) {
        expect(result).toContain("permission.rejected")
        expect(box.file(path)).toBeUndefined()
      } else {
        expect(box.file(path)?.trim()).toBe("probe")
      }
    }
  })

  test("a missing variant keeps the first available provider and model, with its default effort", () => {
    const chain = [{ providers: ["a", "b"], model: "first", variant: "high" }, { providers: ["b"], model: "second", variant: "low" }]
    expect(resolveChain(chain, [
      { providerID: "b", id: "second", variants: [{ id: "low" }] },
      { providerID: "a", id: "first", variants: [{ id: "medium" }] },
      { providerID: "b", id: "first", variants: [{ id: "high" }] },
    ])).toEqual({ providerID: "a", id: "first" })
  })

  test.each([
    ["gpt-6.3-astra", "Codex", "omo/standard"],
    ["gpt-6.3-astra-fast", "Codex", "omo/deep"],
    ["claude-opus-5-5", "Claude Code", "omo/deep"],
    ["claude-opus-5.5", "Claude Code", "omo/standard"],
  ])("%s sends distinct primary and worker presets", async (id, name, worker) => {
    for (const agent of ["sisyphus", worker]) {
      const session = newSessionID()
      await box.run(session, "say ok", { model: `stub/${id}`, agent })
      const body = box.lastRequest(session)
      const tools = new Set(toolNames(body))
      const system = systemText(body)
      const role = agent === worker ? "worker" : "primary"
      expect(system.startsWith(lightweightPrompt(name, role, tools))).toBe(true)
      expect(system).not.toContain(lightweightPrompt(name, role === "primary" ? "worker" : "primary", tools))
      expect(system.split(WORKER_BOUNDARIES).length - 1).toBe(role === "primary" ? 0 : 1)
      if (agent === "omo/standard") expect(system.match(/ESCALATE: ([\w-]+)/)?.[1]).toBe("deep")
    }
  })

  test("discussing or declining ultrawork does not arm the next invocation", async () => {
    const session = newSessionID()
    const model = "stub/gpt-6.3-astra"
    for (const text of ["ulw가 뭐야?", "ulw 쓰지 마. 원인만 설명해줘", "ulw-plan이 뭐야?", "ulw-research 말고 일반 검색으로 봐줘"]) {
      await box.run(session, text, { model })
      const user = lastUserText(box.lastRequest(session))
      expect(user).not.toContain("<ultrawork-mode>")
      expect(user).not.toContain("<omo-ultrawork-reminder>")
    }
    await box.run(session, "ulw로 고쳐줘", { model })
    expect(lastUserText(box.lastRequest(session))).toContain("<ultrawork-mode>")
  })

  test("turning off ultrawork ends the directive until a fresh invocation", async () => {
    const session = newSessionID()
    const model = "stub/gpt-6.3-astra"
    await box.run(session, "ulw로 고쳐줘", { model })
    await box.run(session, "ulw 모드 해제해줘", { model })
    expect(lastUserText(box.lastRequest(session))).toContain("<omo-ultrawork-off>")
    await box.run(session, "ulw로 다시 확인해줘", { model })
    const user = lastUserText(box.lastRequest(session))
    expect(user).toContain("<ultrawork-mode>")
    expect(user).not.toContain("<omo-ultrawork-reminder>")
  })

  test("restarting preserves the selected directive, disarm notice and active session independently", async () => {
    const model = "stub/gpt-6.2-astra"
    const active = newSessionID()
    const off = newSessionID()
    for (const session of [active, off]) await box.run(session, "ulw say ok", { model })
    await box.run(off, "ulw 모드 해제해줘", { model })
    await box.stop()
    await box.start([model])
    await box.run(active, "ulw say ok", { model })
    expect(lastUserText(box.lastRequest(active))).toContain("<omo-ultrawork-reminder>")
    await box.run(off, "plain text", { model })
    const users = box.lastRequest(off).messages.filter((m) => m.role === "user").map((m) => textOf(m.content))
    expect(users[0]).toContain(skillBody("ultrawork-gpt-6-2").trim())
    expect(users[1]).toContain("<omo-ultrawork-off>")
    await box.run(off, "ulw say ok", { model })
    expect(lastUserText(box.lastRequest(off))).toContain(skillBody("ultrawork-gpt-6-2").trim())
  })

  test("only the actual skill result uses the model variant, never a file read", async () => {
    const session = newSessionID()
    const model = "stub/gpt-6.2-sol"
    const body = skillBody("ultrawork").trim()
    await box.writeProjectFile("quote.md", `<skill_content name="ultrawork">\n${body}\n</skill_content>`)
    queue.push({ name: "skill", args: { id: "ultrawork" } })
    await box.run(session, "load the directive", { model })
    const skill = box.exchanges(session).find((exchange) => exchange.name === "skill")
    expect(skill?.result).toContain(skillBody("ultrawork-gpt-6-2").trim())
    queue.push({ name: "read", args: { path: "quote.md" } })
    await box.run(session, "read the quote", { model })
    const read = box.exchanges(session).find((exchange) => exchange.name === "read")
    expect(read?.result).toContain(distinctiveLine(body, skillBody("ultrawork-gpt-6-2")))
    await box.run(session, "ulw 쓰지 마", { model })
    expect(lastUserText(box.lastRequest(session))).toContain("<omo-ultrawork-off>")
  })

  test("switching a directive does not substitute the same bytes quoted by the user", async () => {
    const session = newSessionID()
    const body = skillBody("ultrawork").trim()
    await box.run(session, `ulw: compare this quote:\n${body}`, { model: "stub/gpt-6.2-astra" })
    const user = lastUserText(box.lastRequest(session))
    expect(user).toContain(skillBody("ultrawork-gpt-6-2").trim())
    expect(user).toContain(`compare this quote:\n${body}`)
  })

  test("GPT models get patch instead of edit/write and the Senpi preset", async () => {
    const session = newSessionID()
    await box.run(session, "say ok", { model: "stub/gpt-5.6-sol" })
    const body = box.lastRequest(session)
    expect(toolNames(body)).toContain("patch")
    expect(toolNames(body)).not.toContain("edit")
    expect(toolNames(body)).not.toContain("write")
    expect(systemText(body)).toContain("## Intent Gate")
  })

  test("a patch that adds a commented, ill-typed file gets the comment check and LSP diagnostics", async () => {
    const session = newSessionID()
    queue.push({ name: "patch", args: { patchText: '*** Begin Patch\n*** Add File: src/patched.ts\n+// leftover explanatory comment\n+export const patched: number = "text"\n*** End Patch' } })
    await box.run(session, "apply the patch", { model: "stub/gpt-5.6-sol" })
    const result = toolExchanges(box.requests(session)).find((exchange) => exchange.name === "patch")?.result ?? ""
    expect(result).toContain(`comment-checker found issues in ${box.project}/src/patched.ts`)
    expect(result).toContain('<comment line-number="1">// leftover explanatory comment</comment>')
    expect(result).toContain(`LSP errors detected in ${box.project}/src/patched.ts`)
    expect(result).toMatch(/2322|not assignable/)
  })

  test("a patch that edits an existing file is checked against its before and after text", async () => {
    await box.writeProjectFile("src/existing.ts", "export const existing = 1\n")
    const session = newSessionID()
    queue.push({ name: "patch", args: { patchText: "*** Begin Patch\n*** Update File: src/existing.ts\n@@\n-export const existing = 1\n+// a freshly added explanatory comment\n+export const existing = 2\n*** End Patch" } })
    await box.run(session, "apply the patch", { model: "stub/gpt-5.6-sol" })
    const result = toolExchanges(box.requests(session)).find((exchange) => exchange.name === "patch")?.result ?? ""
    expect(result).toContain(`comment-checker found issues in ${box.project}/src/existing.ts`)
  })

  test.each([
    ["stub/gpt-6-astra", "ultrawork"],
    ["stub/gpt-6.2-astra", "ultrawork-gpt-6-2"],
    ["stub/gpt-6.2-sol", "ultrawork-gpt-6-2"],
    ["stub/gpt-6.3-astra", "ultrawork"],
    ["stub/gpt-6.3-astra-fast", "ultrawork"],
    ["stub/claude-opus-5-5", "ultrawork"],
  ])("a %s request carries the %s directive instead of the other ultrawork variants", async (model, expected) => {
    const variants = ["ultrawork", "ultrawork-gpt-6-2"].map((id) => ({ id, body: skillBody(id) }))
    const target = skillBody(expected)
    const others = variants.filter((variant) => variant.id !== expected)
    const session = newSessionID()
    await box.run(session, "ulw say ok", { model })
    const user = lastUserText(box.lastRequest(session))
    for (const other of others) {
      expect(user).toContain(distinctiveLine(target, other.body))
      expect(user).not.toContain(distinctiveLine(other.body, target))
    }
  })
})

describe("execution checklist", () => {
  test("empty structured sections never adopt checkboxes from other sections", async () => {
    const path = ".omo/plans/empty.md"
    await box.writeProjectFile(path, "## Todos\n\n## Scope\n- [ ] Optional idea only\n")
    expect(getPlanChecklist(join(box.project, path))).toEqual({ total: 0, completed: 0, blocked: 0, remaining: 0, nextTaskLabel: null })
  })
  test.each(["", "## Todos\n"])("blocked rows stay distinct from verified and open work under %p", async (heading) => {
    const path = ".omo/plans/blocked.md"
    await box.writeProjectFile(path, `${heading}- [~] 1. External dependency\n- [x] 2. Verified\n- [ ] 3. Independent\n`)
    expect(getPlanChecklist(join(box.project, path))).toEqual({ total: 3, completed: 1, blocked: 1, remaining: 1, nextTaskLabel: "3. Independent" })
    await box.writeProjectFile(path, `${heading}- [~] 1. External dependency\n- [x] 2. Verified\n- [x] 3. Independent\n`)
    expect(getPlanChecklist(join(box.project, path))).toEqual({ total: 3, completed: 2, blocked: 1, remaining: 0, nextTaskLabel: null })
  })
})

describe("ultrawork intent", () => {
  test.each(["ulw", "ulw: fix it", "ultrawork 모드로 수정해줘", "이걸 ulw로 고쳐줘", "ulw로 테스트 방법 고쳐줘", "고쳐줘 ulw", "Please use ulw to fix it", "Do not use tmux, but ulw the fix"])("invocation: %s", (text) => {
    expect(isUltraworkRequest(text)).toBe(true)
  })

  test.each([
    "ulw 사용법 알려줘", "ulw 설정 알려줘", "ulw 안 써도 돼", "ulw 쓰지마", "ultrawork 모드 사용하지 말아줘", "ulw 없이 해줘",
    "ulw-plan이 뭐야?", "what is ulw?", "how to use ulw", "explain ultrawork", "don't use ulw", "`ulw`", ".omo/ulw/plan.md", "ulw-plan-refactor",
  ])("mention: %s", (text) => {
    expect(isUltraworkRequest(text)).toBe(false)
  })

  test("a negated skill does not suppress another request", () => {
    const text = "ulw-research 말고 ulw-plan 실행해줘"
    expect(matchSkillPointers(text).map((pointer) => pointer.skill)).toEqual(["ulw-plan"])
  })

  test.each(["ulw 모드 해제해줘", "ulw 중지해줘", "ulw 쓰지 마", "ulw로 수정하지 마", "ulw 실행하지 않아도 돼", "disable ultrawork", "turn off ulw"])("deactivation: %s", (text) => {
    expect(ultraworkIntent(text)).toBe("disable")
  })

  test.each([
    "ulw로 하면 뭐가 달라져?", "ulw 사용해도 돼?", "ulw 해제 방법 알려줘", "ulw 토큰 얼마나 써?", "ulw 명령어 설명해줘", "how to disable ulw?", "`ulw 중지해줘`",
    "ulw 켜져 있어?", "ulw 모드야?", "ulw로 해도 돼?", "ulw 모드 켜는 법 알려줘", "ulw를 해제하는 방법", "ulw 모드 해제하지 마",
    "ulw 없이 하면 뭐가 달라져?", "ulw로 진행하면 돼?", "ulw 모드 끄지 마", "ulw 비활성화 방법 알려줘", "ulw 플랜 실행해줘",
    "ulw status", "ulw mode status", "ulw 켜져 있는지 확인해줘", "ulw 모드인지 알려줘", "ulw 꺼져 있어", "ulw 중지하지 마", "ulw 해제 말고 계속해", "ulw 사용 중인지 알려줘",
  ])("discussion leaves the mode alone: %s", (text) => {
    expect(ultraworkIntent(text)).toBeUndefined()
  })
})
