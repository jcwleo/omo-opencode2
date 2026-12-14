import type { Message } from "@opencode/ai"
import type { Plugin } from "@opencode/plugin"
import { isRecord } from "../omo/shared.ts"

export const UPDATE = "persistent_update"
const statuses = { active: "진행 중", blocked: "차단", paused: "보류", done: "검증 완료", cancelled: "취소" }
type Task = { id: string; criterion: string; status: keyof typeof statuses; evidence: string }
export type Mode = { until: number | null; next: string; history: string[]; tasks: Task[] }

export const TASK_INPUT = {
  type: "array",
  description: "Upsert by stable id; omitted tasks remain unchanged. Never mark done without verification.",
  minItems: 1, maxItems: 12,
  items: {
    type: "object",
    properties: {
      id: { type: "string", minLength: 1, maxLength: 64 },
      criterion: { type: "string", description: "Observable success condition. Required on creation.", maxLength: 300 },
      status: { type: "string", enum: Object.keys(statuses) },
      evidence: { type: "string", description: "Verification result for done, or missing requirement for blocked.", maxLength: 400 },
    },
    required: ["id", "status"], additionalProperties: false,
  },
} as const

function taskFrom(input: unknown, previous?: Task): Task | string {
  if (!isRecord(input) || typeof input.id !== "string" || !input.id.trim() || input.id.length > 64) return "Provide a stable task id."
  const id = input.id.trim()
  const criterion = input.criterion === undefined ? previous?.criterion : input.criterion
  if (typeof criterion !== "string" || !criterion.trim() || criterion.length > 300) return `Provide a success criterion for ${id}.`
  const status = input.status
  if (status !== "active" && status !== "blocked" && status !== "paused" && status !== "done" && status !== "cancelled") return `Invalid status for ${id}.`
  const evidence = input.evidence ?? ""
  if (typeof evidence !== "string" || evidence.length > 400) return `Invalid evidence for ${id}.`
  if ((status === "done" || status === "blocked") && !evidence.trim()) return `${id} needs verification evidence or a concrete blocker.`
  return { id, criterion: criterion.trim(), status, evidence: evidence.trim() }
}

function upsert(tasks: Task[], input: unknown): string | undefined {
  if (!Array.isArray(input) || !input.length || input.length > 12) return "Provide 1–12 task updates."
  const seen = new Set<string>()
  for (const value of input) {
    const id = isRecord(value) && typeof value.id === "string" ? value.id.trim() : undefined
    const index = tasks.findIndex((task) => task.id === id)
    const task = taskFrom(value, tasks[index])
    if (typeof task === "string") return task
    if (seen.has(task.id)) return `Duplicate task: ${task.id}.`
    seen.add(task.id)
    if (index < 0) tasks.push(task)
    else tasks[index] = task
  }
  while (tasks.length > 12) {
    const closed = tasks.findIndex((t) => !seen.has(t.id) && (t.status === "done" || t.status === "cancelled"))
    if (closed < 0) return "At most 12 tracked tasks. Resolve outstanding tasks before adding more."
    tasks.splice(closed, 1)
  }
}

function modeFrom(value: unknown): Mode | undefined {
  if (!isRecord(value)) return
  const until = value.until
  if (until !== null && !(typeof until === "number" && new Date(until).getTime() > Date.now())) return
  const next = typeof value.next === "string" ? value.next.slice(0, 300) : ""
  const history = Array.isArray(value.history)
    ? value.history.filter((line): line is string => typeof line === "string" && line.length <= 500).slice(-5)
    : []
  const tasks: Task[] = []
  if (Array.isArray(value.tasks) && value.tasks.length && upsert(tasks, value.tasks)) return
  return { until, next, history, tasks }
}

export function progressLines(mode: Mode): string[] {
  return [
    ...(mode.next ? [`다음 작업: ${mode.next}`] : []),
    ...mode.tasks.map((task) => `[${statuses[task.status]}] ${task.id}: ${task.criterion}${task.evidence ? ` — ${task.evidence}` : ""}`),
    ...mode.history.map((text) => `진행: ${text}`),
  ]
}

export function restoreProgress(messages: Message[], mode: Mode, question?: string) {
  const first = messages[0]
  if (!first || (!mode.next && !mode.history.length && !mode.tasks.length && !question)) return
  // Keep model-authored text out of system instructions and separate from actual user replies.
  const MessageClass = first.constructor as typeof Message
  const checkpoint = JSON.stringify({ next: mode.next, history: mode.history, tasks: mode.tasks, pendingQuestion: question }).replaceAll("<", "\\u003c")
  messages.unshift(new MessageClass({
    role: "user",
    content: [{ type: "text", text: `<omo-persistent-checkpoint>${checkpoint}</omo-persistent-checkpoint>` }],
    metadata: { source: "omo-persistent-checkpoint" },
  }))
}

export function persistentState(storage: Plugin.Context["storage"]) {
  const key = (id: string) => `persistent/${id}`
  const read = async (id: string) => modeFrom(await storage.get(key(id)))
  // Tool calls may run concurrently. In particular, a late checkpoint must not undo /persistent off.
  const writes = new Map<string, Promise<void>>()
  async function change<T>(id: string, action: (current: Mode | undefined) => Promise<T>): Promise<T> {
    const result = (writes.get(id) ?? Promise.resolve()).then(async () => action(await read(id)))
    const tail = result.then(() => {}, () => {})
    writes.set(id, tail)
    try {
      return await result
    } finally {
      if (writes.get(id) === tail) writes.delete(id)
    }
  }
  async function mode(id: string) {
    await writes.get(id)
    return read(id)
  }
  const remove = (id: string) => change(id, () => storage.remove(key(id)))
  const enable = (id: string, until: number | null) => change(id, async (current) => {
    const active = { next: "", history: [], tasks: [], ...current, until }
    await storage.set(key(id), active)
    return active
  })
  const update = (id: string, input: unknown) => change(id, async (current) => {
    if (!current) return "Persistent mode is not active."
    if (!isRecord(input) || (input.next === undefined && input.summary === undefined && input.tasks === undefined)) return "Provide next, summary or tasks."
    if (input.tasks !== undefined) {
      const error = upsert(current.tasks, input.tasks)
      if (error) return `Not saved: ${error}`
    }
    if (input.next !== undefined) {
      if (typeof input.next !== "string" || input.next.length > 300) return "next must have at most 300 characters."
      current.next = input.next.trim()
    }
    if (input.summary !== undefined) {
      if (typeof input.summary !== "string" || !input.summary.trim() || input.summary.length > 500) return "Provide a concise progress summary."
      const summary = input.summary.trim()
      if (current.history.at(-1) !== summary) current.history = [...current.history, summary].slice(-5)
    }
    await storage.set(key(id), current)
    const remaining = current.tasks.filter((t) => t.status === "active" || t.status === "blocked")
    return `Persistent progress saved. Outstanding: ${remaining.map((t) => `${t.id} (${t.status})`).join(", ") || "none"}.`
  })
  const pause = (id: string) => change(id, async (current) => {
    if (!current) return
    current.next = ""
    for (const task of current.tasks) {
      if (task.status === "active") task.status = "paused"
    }
    await storage.set(key(id), current)
  })
  const clearWait = (id: string, next: string) => change(id, async (current) => {
    if (current?.next === next) await storage.set(key(id), { ...current, next: "" })
  })
  return { mode, remove, enable, update, pause, clearWait }
}
