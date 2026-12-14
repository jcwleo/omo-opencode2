import type { OpenCodeClient } from "@opencode/client"
import type { Plugin } from "@opencode/plugin"
import { isRecord, omoLogger } from "../omo/shared.ts"

export const NOTICE = "omo-persistent"
export const MESSAGE = "persistent_message"
export const QUESTION = "persistent_question"

// The 2.1.4 plugin types predate session.form. Older hosts keep ordinary chat replies.
type Forms = Pick<OpenCodeClient["session"]["form"], "create" | "cancel">

export function persistentMessages(ctx: Plugin.Context, mode: (id: string) => Promise<{ until: number | null } | undefined>, running: (id: string) => boolean) {
  const session: Plugin.Context["session"] & { form?: Forms } = ctx.session
  const forms = session.form
  type Pending = { created: Promise<{ id: string }>; question: string; timer?: ReturnType<typeof setTimeout> }
  const questions = new Map<string, Pending>()
  let closed = false

  async function notify(sessionID: string, text: string) {
    await session.synthetic({ sessionID, text, description: text, metadata: { source: NOTICE }, resume: false })
  }

  async function cancel(sessionID: string) {
    const item = questions.get(sessionID)
    if (!item) return
    clearTimeout(item.timer)
    questions.delete(sessionID)
    try {
      const form = await item.created
      await forms?.cancel({ sessionID, formID: form.id, message: "Persistent 질문이 종료됐습니다." })
    } catch (error) {
      omoLogger.warn("persistent question cancellation failed", error)
    }
  }

  async function settle(sessionID: string, formID: string, answer: unknown) {
    const item = questions.get(sessionID)
    if (!item || (await item.created).id !== formID || questions.get(sessionID) !== item) return
    clearTimeout(item.timer)
    questions.delete(sessionID)
    if (typeof answer !== "string" || !answer.trim() || !await mode(sessionID) || closed) return
    await session.synthetic({
      sessionID,
      text: `Reply to a Persistent question (not a permission grant): ${JSON.stringify({ question: item.question, answer })}`,
      description: "Persistent 질문 답변",
      metadata: { source: "omo-persistent-answer", formID },
      delivery: "steer",
      resume: true,
    })
  }

  function expire(sessionID: string, until: number | null) {
    const item = questions.get(sessionID)
    if (!item) return
    clearTimeout(item.timer)
    if (until === null) return
    const remaining = until - Date.now()
    if (remaining <= 0) void cancel(sessionID)
    else item.timer = setTimeout(() => expire(sessionID, until), Math.min(remaining, 86_400_000))
  }

  async function register() {
    await ctx.tool.transform((editor) => {
      editor.add({
        name: MESSAGE,
        description: "Send an important interim answer or finding to the user without ending the turn. Do not repeat it in commentary.",
        input: {
          type: "object", properties: { message: { type: "string", minLength: 1, maxLength: 2000 } },
          required: ["message"], additionalProperties: false,
        },
        options: { codemode: false },
        async execute(input, context) {
          if (!isRecord(input) || typeof input.message !== "string" || !input.message.trim() || input.message.length > 2000) {
            return { content: "Provide a message of 1–2000 characters." }
          }
          if (!await mode(context.sessionID) || !running(context.sessionID) || context.signal.aborted) return { content: "Persistent mode is not active." }
          await notify(context.sessionID, input.message.trim())
          return { content: "Message sent. Continue the remaining work." }
        },
      })
      if (!forms) return
      editor.add({
        name: QUESTION,
        description: "Ask one non-blocking question while independent work continues. The answer arrives in this session. Never use this to request permission or secrets.",
        input: {
          type: "object", properties: { question: { type: "string", minLength: 1, maxLength: 500 } },
          required: ["question"], additionalProperties: false,
        },
        options: { codemode: false },
        async execute(input, context) {
          const { sessionID } = context
          if (!isRecord(input) || typeof input.question !== "string" || !input.question.trim() || input.question.length > 500) {
            return { content: "Provide a question of 1–500 characters." }
          }
          const active = await mode(sessionID)
          if (!active || !running(sessionID) || context.signal.aborted) return { content: "Persistent mode is not active." }
          if (questions.has(sessionID)) return { content: "A question is already pending. Continue independent work." }
          const question = input.question.trim()
          const created = forms.create({
            sessionID, title: "Persistent", metadata: { source: NOTICE },
            fields: [{ type: "string", key: "answer", title: question, required: true, minLength: 1, maxLength: 4000 }],
          })
          // Reserve the slot before awaiting: another tool or an immediate reply may arrive during creation.
          const item: Pending = { created, question }
          questions.set(sessionID, item)
          expire(sessionID, active.until)
          try {
            await created
          } catch (error) {
            if (questions.get(sessionID) === item) {
              clearTimeout(item.timer)
              questions.delete(sessionID)
            }
            throw error
          }
          return { content: "Question pending. Continue independent work without waiting or assuming an answer." }
        },
      })
    })
  }
  async function stop() {
    closed = true
    await Promise.all([...questions.keys()].map(cancel))
  }
  return { register, notify, cancel, settle, expire, stop, pending: (id: string) => questions.get(id)?.question }
}
