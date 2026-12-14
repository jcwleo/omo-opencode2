import type { Plugin } from "@opencode/plugin"
import { isRecord, omoLogger } from "../omo/shared.ts"
import { persistentInstructions } from "../prompts/persistent.ts"
import { MESSAGE, NOTICE, persistentMessages, QUESTION } from "./persistent-messages.ts"
import { persistentState, progressLines, restoreProgress, TASK_INPUT, UPDATE } from "./persistent-state.ts"

const HOUR = 3_600_000
const HALF_DAY = 12 * HOUR
const SLEEP = "persistent_sleep"
const CLOCK = "persistent_time"
const TOOLS = [SLEEP, CLOCK, MESSAGE, QUESTION, UPDATE]
const USAGE = "사용법: /persistent [on | off | status | 30m | 6h]"

type Turn = {
  anchor: number
  until: number | null
  clock: number
  pending: boolean
  wake?: (reason: string) => void
  next?: string
}

export function persistentBudget(anchor: number, now: number, until: number | null) {
  // A long wait renews once on the next request, not once per missed interval.
  const start = now - anchor >= HALF_DAY ? now : anchor
  return { anchor: start, deadline: Math.min(start + 24 * HOUR, until ?? Infinity) }
}

export function clockReminder(previous: number, now: number): number {
  return now < previous || now - previous >= 60_000 ? now : previous
}

function duration(arg: string): number | undefined {
  const match = /^([1-9]\d{0,5})(m|h)$/.exec(arg)
  if (!match) return
  return Number(match[1]) * (match[2] === "m" ? 60_000 : HOUR)
}

function wait(turn: Turn, seconds: number, signal: AbortSignal): Promise<string> {
  if (signal.aborted || turn.pending) return Promise.resolve("New input or cancellation; reassess before waiting.")
  const remaining = (turn.until ?? Infinity) - Date.now()
  if (remaining <= 0) return Promise.resolve("Persistent mode expired.")
  return new Promise((resolve) => {
    const abort = () => wake("Cancelled.")
    const wake = (reason: string) => {
      clearTimeout(timer)
      signal.removeEventListener("abort", abort)
      delete turn.wake
      resolve(`${reason} ${new Date().toISOString()}`)
    }
    const timer = setTimeout(() => wake(remaining <= seconds * 1000 ? "Persistent mode expired." : "Wait completed."), Math.min(remaining, seconds * 1000))
    turn.wake = wake
    signal.addEventListener("abort", abort, { once: true })
  })
}

export async function registerPersistent(ctx: Plugin.Context): Promise<() => Promise<void>> {
  const turns = new Map<string, Turn>()
  const { mode, enable, remove, update, pause, clearWait } = persistentState(ctx.storage)
  const finish = (id: string) => {
    turns.get(id)?.wake?.("Persistent wait stopped.")
    turns.delete(id)
  }
  const messages = persistentMessages(ctx, mode, (id) => turns.has(id))
  await messages.register()
  await ctx.command.transform((editor) => {
    editor.add({
      name: "persistent",
      description: `현재 세션의 지속 작업 모드를 전환합니다. ${USAGE}`,
      async execute({ sessionID, prompt }) {
        const notify = (text: string) => messages.notify(sessionID, text)
        const session = await ctx.session.get({ sessionID })
        if (session.parentID !== undefined) return notify("Persistent는 상위 세션에서만 사용할 수 있습니다.")
        const arg = prompt.text.trim().toLowerCase()
        const current = await mode(sessionID)
        const ms = duration(arg)
        if (arg === "off" || (arg === "" && current)) {
          await remove(sessionID)
          finish(sessionID)
          await messages.cancel(sessionID)
          return notify("Persistent 꺼짐")
        }
        let active = current
        if (ms !== undefined || arg === "" || arg === "on") {
          active = await enable(sessionID, ms === undefined ? null : Date.now() + ms)
          messages.expire(sessionID, active.until)
          finish(sessionID)
        } else if (arg !== "status") return notify(USAGE)
        if (!active) return notify("Persistent 꺼짐")
        const next = turns.get(sessionID)?.next
        const limit = active.until === null ? "" : ` · ${new Date(active.until).toISOString()}까지`
        const question = messages.pending(sessionID)
        const status = `Persistent 켜짐${limit}${next ? ` · 대기 중: ${next}` : ""}${question ? ` · 답변 대기: ${question}` : ""}`
        await notify([status, ...progressLines(next ? { ...active, next: "" } : active)].join("\n"))
      },
    })
  })

  for (const hook of ["compaction", "generate"] as const) {
    await ctx.session.hook(hook, (event) => {
      event.messages = event.messages.filter((message) => message.metadata?.source !== NOTICE)
      for (const name of TOOLS) delete event.tools[name]
    })
  }

  await ctx.session.hook("context", async (event) => {
    // Command feedback is for the user, not a future prompt or a task to resume.
    event.messages = event.messages.filter((message) => message.metadata?.source !== NOTICE)
    const active = await mode(event.sessionID)
    if (!active || (await ctx.agent.get({ agentID: event.agent })).data.mode === "subagent") {
      finish(event.sessionID)
      for (const name of TOOLS) delete event.tools[name]
      return
    }
    const now = Date.now()
    const turn = turns.get(event.sessionID) ?? { anchor: now, clock: now, until: active.until, pending: false }
    const budget = persistentBudget(turn.anchor, now, active.until)
    turn.anchor = budget.anchor
    turn.clock = clockReminder(turn.clock, now)
    turn.pending = false
    turns.set(event.sessionID, turn)
    restoreProgress(event.messages, active, messages.pending(event.sessionID))
    event.system.push({ type: "text", text: persistentInstructions(new Set(Object.keys(event.tools))) })
    event.system.push({ type: "text", text: `Work window from ${new Date(budget.anchor).toISOString()} to ${new Date(budget.deadline).toISOString()} (renews after 12 hours).` })
    if (active.until !== null) event.system.push({ type: "text", text: `Persistent work must stop by ${new Date(active.until).toISOString()}.` })
    event.system.push({ type: "text", text: `<current_time>${new Date(turn.clock).toISOString()}</current_time> (updated at most once a minute)` })
  })

  await ctx.tool.transform((editor) => {
    editor.add({
      name: UPDATE,
      description: "Save the next action or a meaningful progress milestone for this session. Use the user's language. Never store secrets.",
      input: {
        type: "object",
        properties: {
          next: { type: "string", maxLength: 300, description: "Concrete next action. Empty string clears it." },
          summary: { type: "string", minLength: 1, maxLength: 500, description: "What changed and how it was verified." },
          tasks: TASK_INPUT,
        },
        additionalProperties: false,
      },
      options: { codemode: false },
      async execute(input, context) {
        if (!turns.has(context.sessionID) || context.signal.aborted) return { content: "Persistent mode is not active." }
        return { content: await update(context.sessionID, input) }
      },
    })
    editor.add({
      name: CLOCK,
      description: "Read the current UTC time and the remaining Persistent mode limit, if any.",
      input: { type: "object", properties: {}, additionalProperties: false },
      options: { codemode: false },
      async execute(_input, context) {
        const turn = turns.get(context.sessionID)
        if (!turn) return { content: "Persistent mode is not active." }
        const now = Date.now()
        return { content: JSON.stringify({
          utc: new Date(now).toISOString(),
          remainingSeconds: turn.until === null ? null : Math.max(0, Math.ceil((turn.until - now) / 1000)),
        }) }
      },
    })
    editor.add({
      name: SLEEP,
      description: "Wait for an external event without ending this turn. New steering input wakes the wait early.",
      input: {
        type: "object",
        properties: {
          seconds: { type: "integer", minimum: 1, maximum: HALF_DAY / 1000 },
          next: { type: "string", description: "Next check and stopping condition, in the user's language.", minLength: 1, maxLength: 300 },
        },
        required: ["seconds", "next"],
        additionalProperties: false,
      },
      options: { codemode: false },
      async execute(input, context) {
        const turn = turns.get(context.sessionID)
        if (!turn) return { content: "Persistent mode is not active." }
        if (!isRecord(input) || typeof input.seconds !== "number" || !Number.isInteger(input.seconds)
          || input.seconds < 1 || input.seconds > HALF_DAY / 1000 || typeof input.next !== "string"
          || !input.next.trim() || input.next.length > 300) return { content: "Provide seconds (1–43200) and next (1–300 characters)." }
        const next = input.next.trim()
        if (turn.next) return { content: "A wait is already running." }
        if (turn.pending || context.signal.aborted) return { content: "New input or cancellation; reassess before waiting." }
        turn.next = next
        try {
          await update(context.sessionID, { next })
          if (turns.get(context.sessionID) !== turn) return { content: "Persistent wait stopped." }
          const content = await wait(turn, input.seconds, context.signal)
          if (turns.get(context.sessionID) === turn) await clearWait(context.sessionID, next)
          return { content }
        } finally {
          delete turn.next
        }
      },
    })
  })

  const controller = new AbortController()
  void (async () => {
    for await (const event of ctx.event.subscribe({ signal: controller.signal })) {
      if (event.type === "form.replied" || event.type === "form.cancelled") {
        await messages.settle(event.data.sessionID, event.data.id, event.type === "form.replied" ? event.data.answer.answer : undefined)
          .catch((error: unknown) => omoLogger.warn("persistent answer delivery failed", error))
      } else if (event.type === "session.inbox.enqueued" && event.data.item.delivery === "steer") {
        if (event.data.item.type === "synthetic" && event.data.item.payload.metadata?.source === NOTICE) continue
        // A steer can arrive while the model is still producing the sleep call.
        const turn = turns.get(event.data.sessionID)
        if (turn) {
          turn.pending = true
          turn.wake?.("New input arrived.")
        }
      } else if (event.type === "session.execution.succeeded" || event.type === "session.execution.failed"
        || event.type === "session.execution.interrupted" || event.type === "session.archived" || event.type === "session.deleted") {
        const running = turns.has(event.data.sessionID)
        finish(event.data.sessionID)
        if (running && (event.type === "session.execution.failed" || event.type === "session.archived"
          || (event.type === "session.execution.interrupted" && event.data.reason !== "superseded"))) {
          await pause(event.data.sessionID).catch((error: unknown) => omoLogger.warn("persistent pause failed", error))
        }
        if (event.type !== "session.execution.succeeded") await messages.cancel(event.data.sessionID)
        if (event.type === "session.deleted") {
          await remove(event.data.sessionID).catch((error: unknown) => omoLogger.warn("persistent cleanup failed", error))
        }
      }
    }
  })().catch((error: unknown) => {
    if (!controller.signal.aborted) omoLogger.warn("persistent event subscription stopped", error)
  })
  return () => {
    controller.abort()
    for (const id of turns.keys()) finish(id)
    return messages.stop()
  }
}
