import type { Message } from "@opencode/ai"
import { Skill, type Plugin } from "@opencode/plugin"
import { MessageNotes } from "../omo/message-notes.ts"
import { isRecord } from "../omo/shared.ts"
import { ULTRAWORK_GPT62_SKILL, ULTRAWORK_SKILL } from "../skills/ids.ts"
import { matchSkillPointers, renderSkillPointer, ultraworkIntent } from "./keywords.ts"
import { resolvePresetName } from "./model-variants.generated.js"

// omo-senpi's re-arm nudge: a session whose transcript already holds the directive gets this line instead of the full text again.
const ULTRAWORK_REMINDER =
  "<omo-ultrawork-reminder>ultrawork mode is already armed for this session - the ultrawork directive above remains binding; re-read it and continue.</omo-ultrawork-reminder>"
const ULTRAWORK_OFF = "<omo-ultrawork-off>Ultrawork is off. Earlier mode directives and reminders no longer apply. Follow the current request.</omo-ultrawork-off>"

type ModeEvent = "attached" | "loaded" | "reminder" | "off"
type ModeHistory = Record<string, ModeEvent>

type UltraworkSkillID = typeof ULTRAWORK_SKILL | typeof ULTRAWORK_GPT62_SKILL
type UltraworkVariants = Readonly<Record<UltraworkSkillID, string>>

export function ultraworkSkillFor(modelID: string): UltraworkSkillID {
  return resolvePresetName({ providerID: "", modelID }) === "gpt-6-2" ? ULTRAWORK_GPT62_SKILL : ULTRAWORK_SKILL
}

function ultraworkVariants(skills: readonly Skill.Info[]): UltraworkVariants | undefined {
  const body = (id: string): string | undefined => skills.find((skill) => String(skill.id) === id)?.content.trim()
  const base = body(ULTRAWORK_SKILL)
  const gpt62 = body(ULTRAWORK_GPT62_SKILL)
  if (base === undefined || gpt62 === undefined) return undefined
  return { [ULTRAWORK_SKILL]: base, [ULTRAWORK_GPT62_SKILL]: gpt62 }
}

function withDirective(message: Message, variants: UltraworkVariants, attached: boolean): Message {
  const content = [...message.content]
  const body = variants[ULTRAWORK_SKILL]
  let changed = false
  for (const [index, part] of content.entries()) {
    const text = part.type === "text" && attached ? part.text
      : part.type === "tool-result" && part.name === "skill" && part.result.type === "text" ? part.result.value : undefined
    if (typeof text !== "string" || !text.startsWith('<skill_content name="ultrawork">')) continue
    const start = text.indexOf(body)
    if (start < 0 || start > text.indexOf("</skill_content>")) continue
    const value = text.replace(body, () => variants[ULTRAWORK_GPT62_SKILL])
    if (part.type === "text") content[index] = { ...part, text: value }
    if (part.type === "tool-result") content[index] = { ...part, result: { type: "text", value } }
    changed = true
    if (attached) break
  }
  if (!changed) return message
  const MessageClass = message.constructor as typeof Message
  return new MessageClass({ ...message, content })
}

export async function registerPromptHooks(ctx: Plugin.Context, skills: readonly Skill.Info[]): Promise<void> {
  const skillIds = new Set(skills.map((skill) => String(skill.id)))
  const variants = ultraworkVariants(skills)
  const histories = new Map<string, Promise<ModeHistory>>()
  const turnNotes = new MessageNotes()
  const historyFor = (sessionID: string): Promise<ModeHistory> => {
    const cached = histories.get(sessionID)
    if (cached) return cached
    const loaded = ctx.storage.get(`ultrawork/${sessionID}`).then((saved) => {
      const history: ModeHistory = {}
      if (isRecord(saved)) {
        for (const [id, kind] of Object.entries(saved)) {
          if (kind === "attached" || kind === "loaded" || kind === "off" || kind === "reminder") history[id] = kind
          if (kind === "off" || kind === "reminder") turnNotes.add(sessionID, id, kind === "off" ? ULTRAWORK_OFF : ULTRAWORK_REMINDER)
        }
      }
      return history
    })
    histories.set(sessionID, loaded)
    return loaded
  }

  await ctx.session.hook("prompt", async (event) => {
    if (typeof event.metadata?.source === "string") return
    const session = await ctx.session.get({ sessionID: event.sessionID })
    if (session.parentID !== undefined) return

    const text = event.prompt.text
    const attached = new Set((event.prompt.skills ?? []).map((skill) => String(skill.id)))
    const notes: string[] = []

    const intent = ultraworkIntent(text)
    if (attached.has(ULTRAWORK_SKILL) || (intent && skillIds.has(ULTRAWORK_SKILL))) {
      const history = await historyFor(event.sessionID)
      const last = Object.values(history).at(-1)
      const armed = last !== undefined && last !== "off"
      let kind: ModeEvent | undefined
      if (attached.has(ULTRAWORK_SKILL)) kind = "attached"
      else if (intent === "disable") kind = armed ? "off" : undefined
      else if (armed) kind = "reminder"
      else {
        event.prompt.skills = [...(event.prompt.skills ?? []), { id: Skill.ID.make(ULTRAWORK_SKILL) }]
        kind = "attached"
      }
      if (kind) {
        history[event.messageID] = kind
        if (kind === "off" || kind === "reminder") notes.push(kind === "off" ? ULTRAWORK_OFF : ULTRAWORK_REMINDER)
        await ctx.storage.set(`ultrawork/${event.sessionID}`, history)
      }
    }

    const pointers = matchSkillPointers(text).filter((pointer) => skillIds.has(pointer.skill) && !attached.has(pointer.skill))
    notes.push(...pointers.map(renderSkillPointer))
    if (notes.length > 0) turnNotes.add(event.sessionID, event.messageID, notes.join("\n\n"))
  })

  await ctx.tool.hook("execute.after", async (event) => {
    if (event.tool !== "skill" || event.status !== "completed" || !isRecord(event.input) || event.input.id !== ULTRAWORK_SKILL) return
    const history = await historyFor(event.sessionID)
    history[event.messageID] = "loaded"
    await ctx.storage.set(`ultrawork/${event.sessionID}`, history)
  })

  await ctx.session.hook("compaction", async (event) => {
    histories.delete(event.sessionID)
    turnNotes.clear(event.sessionID)
    await ctx.storage.remove(`ultrawork/${event.sessionID}`)
  })

  await ctx.session.hook("context", async (event) => {
    const history = await historyFor(event.sessionID)
    turnNotes.apply(event.sessionID, event.messages)
    if (!variants || ultraworkSkillFor(event.model.id) === ULTRAWORK_SKILL) return
    event.messages.forEach((message, index) => {
      const attached = message.role === "user" && message.id !== undefined && history[message.id] === "attached"
      if (attached || message.role === "tool") event.messages[index] = withDirective(message, variants, attached)
    })
  })
}
