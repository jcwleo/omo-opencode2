import { expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { Skill } from "@opencode/plugin"
import { registerUlwExecuteContinuation, SESSION_ID_PREFIX } from "../../src/hooks/ulw-execute-continuation.ts"

type Context = Parameters<typeof registerUlwExecuteContinuation>[0]
type Prompt = Parameters<Parameters<Context["session"]["hook"]>[1]>[0]
type Synthetic = Parameters<Context["session"]["synthetic"]>[0]
type Outcome = "succeeded" | "interrupted"

const sessionID = "ses_continuation"
const start = "2026-12-12T00:00:00Z"
const resume = "Resume ulw-execute on the active plan."
const planPath = ".omo/plans/e2e.md"
const betaPath = ".omo/plans/beta.md"
const open = "- [ ] 1. First\n- [ ] 2. Second\n"

async function fixture(get: Context["session"]["get"] = async () => ({})) {
  const directory = mkdtempSync(join(import.meta.dir, ".continuation-"))
  mkdirSync(join(directory, ".omo/plans"), { recursive: true })
  const sent: Synthetic[] = []
  let onPrompt: (event: Prompt) => void = () => { throw new Error("prompt hook not registered") }
  let pending = Promise.withResolvers<{ outcome: Outcome; acknowledge: () => void } | undefined>()
  let seq = 0
  const stop = await registerUlwExecuteContinuation({
    location: { directory },
    session: {
      async hook(_name, callback) { onPrompt = callback },
      get,
      async synthetic(input) { sent.push(input) },
    },
    event: {
      async *subscribe(options) {
        options?.signal?.addEventListener("abort", () => pending.resolve(undefined), { once: true })
        while (true) {
          const item = await pending.promise
          if (item === undefined) return
          pending = Promise.withResolvers()
          const envelope = { id: `evt_${++seq}`, created: seq, durable: { aggregateID: sessionID, seq, version: 1 as const } }
          if (item.outcome === "succeeded") {
            yield { ...envelope, type: "session.execution.succeeded", data: { sessionID } }
          } else {
            yield { ...envelope, type: "session.execution.interrupted", data: { sessionID, reason: "user" } }
          }
          // The hook's subscriber asks for the next event only after it processed this one.
          item.acknowledge()
        }
      },
    },
  })
  return {
    sent,
    prompt: (text: string, options: { attached?: boolean; source?: string } = {}) => onPrompt({
      sessionID,
      prompt: { text, ...(options.attached ? { skills: [{ id: Skill.ID.make("ulw-execute") }] } : {}) },
      metadata: options.source === undefined ? undefined : { source: options.source },
    }),
    boulder: (options: {
      path?: string; status?: "active" | "paused"; updated?: string
      beta?: "older" | "newer" | "paused" | "duplicate"
    } = {}) => writeFileSync(
      join(directory, ".omo/boulder.json"),
      JSON.stringify({
        schema_version: 2, active_work_id: options.beta === undefined ? "e2e" : "beta",
        works: {
          e2e: {
            work_id: "e2e", active_plan: options.path ?? planPath, plan_name: "e2e",
            session_ids: [`${SESSION_ID_PREFIX}${sessionID}`], status: options.status ?? "active",
            started_at: start, updated_at: options.updated,
          },
          ...(options.beta === undefined ? {} : { beta: {
            work_id: "beta", active_plan: betaPath, plan_name: options.beta === "duplicate" ? "e2e" : "beta",
            session_ids: [`${SESSION_ID_PREFIX}${sessionID}`], status: options.beta === "paused" ? "paused" : "active",
            started_at: options.beta === "newer" || options.beta === "paused" ? "2026-12-12T02:00:00Z" : "2026-12-11T00:00:00Z",
          } }),
        },
      }),
    ),
    plan: (rows = open, path = planPath) => writeFileSync(join(directory, path), `## TODOs\n${rows}`),
    finish(outcome: Outcome = "succeeded") {
      const processed = Promise.withResolvers<void>()
      pending.resolve({ outcome, acknowledge: () => processed.resolve() })
      return processed.promise
    },
    [Symbol.dispose]() {
      stop()
      rmSync(directory, { recursive: true, force: true })
    },
  }
}

test.each([
  "Reply with exactly the word ready.",
  "What is the status of the active plan?",
  "Show the plan progress without continuing.",
  "How do I resume ulw-execute?",
  "ulw-execute: how does it work?",
  "ulw-execute status",
  "Continue the plan discussion.",
  "Do not resume the active plan.",
  "Stop work for now.",
  "Pause ulw-execute.",
  "현황만 알려줘",
  "다른 질문인데, 캐시는 어떻게 동작해?",
  "대기해줘. ulw-execute는 재개하지 마.",
  "> Resume ulw-execute on the active plan.",
])("does not continue a pre-existing plan after %p", async (text) => {
  using box = await fixture()
  box.plan()
  box.boulder()

  box.prompt(text)
  await box.finish()

  expect(box.sent).toHaveLength(0)
})

test.each([
  { text: resume },
  { text: "Please continue the active plan." },
  { text: "/ulw-execute e2e" },
  { text: "ulw-execute e2e" },
  { text: "ulw-execute 실행해줘" },
  { text: "현재 플랜을 계속 진행해줘", attached: true },
  { text: "Run the ulw-execute skill.", attached: true },
  { text: "--worktree /repo --make-pr", attached: true },
  { text: "e2e --worktree /repo", attached: true },
  { text: ".omo/plans/e2e.md", attached: true },
  { text: "Resume the e2e plan." },
  { text: "Resume ulw-execute e2e. Reply with exactly the word ready." },
  { text: "e2e 플랜을 재개해줘" },
])("arms continuation on explicit execution: %p", async ({ text, attached }) => {
  using box = await fixture()
  box.plan()
  box.boulder()

  box.prompt(text, { attached })
  await box.finish()

  expect(box.sent).toEqual([expect.objectContaining({ sessionID, resume: true })])
})

test.each([
  { text: "status", attached: true },
  { text: "help", attached: true },
  { text: "--help", attached: true },
  { text: "How do I resume ulw-execute?", attached: true },
  { text: "현재 플랜 상태가 어때?", attached: true },
  { text: "stop", attached: true },
  { text: "/ulw-execute status" },
  { text: "/ulw-execute e2e. Pause for now." },
])("disarms an active chain on a non-execution request: %p", async ({ text, attached }) => {
  using box = await fixture()
  box.plan()
  box.boulder()
  box.prompt(resume)
  await box.finish()

  box.prompt(text, { attached })
  box.plan("- [x] 1. First\n- [ ] 2. Second\n")
  await box.finish()

  expect(box.sent).toHaveLength(1)
})

test.each([
  { text: "beta", attached: true },
  { text: "/ulw-execute beta" },
  { text: "Resume the beta plan." },
  { text: "Resume ulw-execute beta. Reply with exactly the word ready." },
  { text: "beta 플랜을 재개해줘" },
  { text: "beta", attached: true, beta: "older" },
  { text: "beta", attached: true, beta: "paused" },
  { text: "e2e", attached: true, beta: "duplicate" },
] as const)("does not continue another or ambiguous work for a named request: %p", async (input) => {
  using box = await fixture()
  box.plan()
  box.plan(open, betaPath)
  box.boulder("beta" in input ? { beta: input.beta } : {})

  box.prompt(input.text, "attached" in input ? { attached: input.attached } : {})
  await box.finish()

  expect(box.sent).toHaveLength(0)
})

test.each([false, true])("continues a named registration selected during the user run (existing work: %p)", async (existing) => {
  using box = await fixture()
  if (existing) {
    box.plan()
    box.boulder()
  }
  box.prompt("beta", { attached: true })
  box.plan(open, betaPath)
  box.boulder({ beta: "newer" })
  await box.finish()

  expect(box.sent).toHaveLength(1)
  expect(box.sent[0]?.text).toContain(`${betaPath}\``)
})

test("does not switch a named chain when the same session selects different work", async () => {
  using box = await fixture()
  box.plan()
  box.plan(open, betaPath)
  box.boulder({ beta: "newer" })
  box.prompt("beta", { attached: true })
  await box.finish()

  box.boulder({ beta: "older" })
  await box.finish()

  expect(box.sent).toHaveLength(1)
})

test("does not switch the plan file of a named chain under the same work ID", async () => {
  using box = await fixture()
  box.plan()
  box.boulder()
  box.prompt("e2e", { attached: true })
  await box.finish()

  box.plan(open, betaPath)
  box.boulder({ path: betaPath })
  await box.finish()

  expect(box.sent).toHaveLength(1)
})

test("continues work registered in a fresh user turn", async () => {
  using box = await fixture()
  box.prompt("Implement the requested change.")
  box.plan()
  box.boulder()

  await box.finish()

  expect(box.sent).toHaveLength(1)
})

test("deduplicates unchanged work but continues when the next row or plan changes at the same totals", async () => {
  using box = await fixture()
  box.plan("- [ ] 1. First\n- [x] 2. Second\n")
  box.boulder()
  box.prompt(resume)
  await box.finish()
  await box.finish()
  expect(box.sent).toHaveLength(1)

  box.boulder({ updated: "2026-12-12T01:00:00Z" })
  await box.finish()
  expect(box.sent).toHaveLength(1)

  box.plan("- [x] 1. First\n- [ ] 2. Second\n")
  await box.finish()
  expect(box.sent).toHaveLength(2)

  const newPath = ".omo/plans/other.md"
  box.plan("- [x] 1. First\n- [ ] 2. Second\n", newPath)
  box.boulder({ path: newPath })
  await box.finish()
  expect(box.sent).toHaveLength(3)
})

test.each(["Stop work for now.", "Show only the plan status."])("does not discover work after %p", async (text) => {
  using box = await fixture()
  box.prompt(text)
  box.plan()
  box.boulder()
  await box.finish()
  expect(box.sent).toHaveLength(0)
})

test("does not discover work first registered after the user run ended", async () => {
  using box = await fixture()
  box.prompt("Implement the requested change.")
  await box.finish()
  box.plan()
  box.boulder()
  await box.finish()
  expect(box.sent).toHaveLength(0)
})

test("takes new direction over an armed chain until the user explicitly resumes it", async () => {
  using box = await fixture()
  box.plan()
  box.boulder()
  box.prompt(resume)
  await box.finish()

  box.prompt("Explain the design instead.")
  box.plan("- [x] 1. First\n- [ ] 2. Second\n")
  await box.finish()
  expect(box.sent).toHaveLength(1)

  box.prompt(resume)
  await box.finish()
  expect(box.sent).toHaveLength(2)
})

test("lets a stop prompt supersede a successful run while the session lookup is pending", async () => {
  const lookupStarted = Promise.withResolvers<void>()
  const lookedUp = Promise.withResolvers<{ readonly parentID?: string }>()
  using box = await fixture(() => {
    lookupStarted.resolve()
    return lookedUp.promise
  })
  box.plan()
  box.boulder()
  box.prompt(resume)

  const finished = box.finish()
  await lookupStarted.promise
  box.prompt("Pause ulw-execute.")
  lookedUp.resolve({})
  await finished

  expect(box.sent).toHaveLength(0)
})

test("does not re-activate a paused registration unless the resume turn makes it active", async () => {
  using box = await fixture()
  box.plan()
  box.boulder({ status: "paused" })
  box.prompt(resume)
  await box.finish()
  expect(box.sent).toHaveLength(0)

  box.prompt(resume)
  box.boulder()
  await box.finish()
  expect(box.sent).toHaveLength(1)
})

test("deduplicates the final handoff when all rows are blocked", async () => {
  using box = await fixture()
  box.plan("- [~] 1. Blocker\n")
  box.boulder()
  box.prompt(resume)
  await box.finish()
  await box.finish()
  expect(box.sent).toHaveLength(1)
})

test("does not arm on source-tagged prompts or after a user interrupt", async () => {
  using box = await fixture()
  box.plan()
  box.boulder()
  box.prompt(resume, { source: "omo-agy" })
  await box.finish()
  expect(box.sent).toHaveLength(0)

  box.prompt(resume)
  await box.finish("interrupted")
  await box.finish()
  expect(box.sent).toHaveLength(0)
})

test("caps a chain at eight despite synthetic prompts, and resets on explicit user execution", async () => {
  using box = await fixture()
  box.plan()
  box.boulder()
  box.prompt(resume)
  for (let row = 1; row <= 9; row += 1) {
    box.plan(`- [ ] ${row}. Next\n`)
    await box.finish()
    box.prompt(resume, { source: "omo-ulw-execute-continuation" })
  }
  expect(box.sent).toHaveLength(8)

  box.prompt(resume)
  await box.finish()
  expect(box.sent).toHaveLength(9)
})
