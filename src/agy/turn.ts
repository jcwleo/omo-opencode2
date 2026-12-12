import { lstat, realpath } from "node:fs/promises"
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path"
import { isRecord, wildcardMatches } from "../omo/shared.ts"
import type { PermissionOutcome } from "./acp.ts"

export type PermissionCheck = { readonly action: string; readonly resources: readonly string[]; readonly title: string; readonly paths?: readonly string[] }

export type TurnOutcome = { readonly kind: "finished"; readonly stopReason: string } | { readonly kind: "failed"; readonly error: string }

export type TurnSummary = { readonly sessionID: string; readonly description: string; readonly outcome: TurnOutcome }

type ToolCallState = { readonly name: string; readonly kind: string; readonly title: string; readonly status: string; readonly paths: readonly string[]; readonly command: string | undefined }

const LIST_LIMIT = 20

const text = (value: unknown): string | undefined => (typeof value === "string" && value !== "" ? value : undefined)

const locationPaths = (toolCall: Record<string, unknown>): string[] =>
  Array.isArray(toolCall.locations) ? toolCall.locations.flatMap((location: unknown) => (isRecord(location) && typeof location.path === "string" ? [location.path] : [])) : []

const rawInput = (toolCall: Record<string, unknown>): Record<string, unknown> => (isRecord(toolCall.rawInput) ? toolCall.rawInput : {})

// ACP tool kinds map onto the OpenCode permission actions that guard the same operation, so the calling agent's
// rules (an `edit` deny, a `shell` ask for `git push *`) apply to Antigravity's tools too.
export function permissionCheckFor(toolCall: Record<string, unknown>): PermissionCheck {
  const title = text(toolCall.title) ?? text(toolCall.name) ?? "unnamed tool call"
  const paths = locationPaths(toolCall)
  const input = rawInput(toolCall)
  switch (toolCall.kind) {
    case "edit":
    case "delete":
    case "move":
      return { action: "edit", resources: paths.length > 0 ? paths : [title], title, paths }
    case "read":
    case "search":
      return { action: "read", resources: paths.length > 0 ? paths : [title], title, paths }
    case "execute":
      return { action: "shell", resources: [text(input.CommandLine) ?? title], title }
    case "fetch":
      return { action: "webfetch", resources: [text(input.Url) ?? text(input.url) ?? title], title }
    default:
      return { action: "agy", resources: [text(toolCall.name) ?? title], title }
  }
}

function workspaceResource(cwd: string, path: string): string {
  const resource = relative(cwd, path)
  return resource === ".." || resource.startsWith(`..${sep}`) || isAbsolute(resource) ? path : resource || "."
}

const missingPath = (error: unknown): boolean => isRecord(error) && error.code === "ENOENT"

async function resolveFilePath(path: string): Promise<string> {
  try {
    return await realpath(path)
  } catch (error) {
    if (!missingPath(error) || dirname(path) === path) throw error
    // An edit can create a new path. Resolve its existing parents, but never treat a dangling link as missing.
    const entry = await lstat(path).catch((failure: unknown) => {
      if (!missingPath(failure)) throw failure
      return undefined
    })
    if (entry !== undefined) throw error
    return join(await resolveFilePath(dirname(path)), basename(path))
  }
}

type PathRule = { readonly action: string; readonly resource: string; readonly effect: string }

export async function permissionResources(check: PermissionCheck, cwd: string, rules: readonly PathRule[]): Promise<string[]> {
  if (check.paths === undefined || check.paths.length === 0) return [...check.resources]
  const root = await realpath(cwd)
  const restrictions = rules.filter((rule) => rule.effect !== "allow" && wildcardMatches(rule.action, check.action))
  const aliases = (base: string, absolute: string): string[] => {
    const resource = workspaceResource(base, absolute)
    // Keep an absolute alias when a rule would otherwise lose its match after normalization.
    return resource !== absolute && restrictions.some((rule) => wildcardMatches(rule.resource, absolute) && !wildcardMatches(rule.resource, resource))
      ? [resource, absolute]
      : [resource]
  }
  const resources = await Promise.all(check.paths.map(async (path) => {
    const absolute = resolve(cwd, path)
    // Do not authorize a lexical rewrite of `..` that could traverse a symlink before leaving its parent.
    if (path.split(sep).includes("..")) return [absolute, path]
    const resolved = await resolveFilePath(absolute)
    return [...aliases(cwd, absolute), ...aliases(root, resolved)]
  }))
  return [...new Set(resources.flat())]
}

export function chooseOption(options: unknown, allowed: boolean): PermissionOutcome {
  const wanted = allowed ? "allow_once" : "reject_once"
  const option = (Array.isArray(options) ? options : []).find((candidate: unknown) => isRecord(candidate) && candidate.kind === wanted)
  return isRecord(option) && typeof option.optionId === "string" ? { outcome: "selected", optionId: option.optionId } : { outcome: "cancelled" }
}

function statusLine(outcome: TurnOutcome): string {
  switch (outcome.kind) {
    case "finished":
      return `${backgroundState(outcome)} (${outcome.stopReason})`
    case "failed":
      return `failed: ${outcome.error}`
  }
}

function outcomeNote(outcome: TurnOutcome): string | undefined {
  switch (outcome.kind) {
    case "finished":
      return outcome.stopReason === "end_turn" ? undefined : `stop reason: ${outcome.stopReason}`
    case "failed":
      return `error: ${outcome.error}`
  }
}

export function backgroundState(outcome: TurnOutcome): "completed" | "cancelled" | "interrupted" | "failed" {
  if (outcome.kind === "failed") return "failed"
  switch (outcome.stopReason) {
    case "end_turn": return "completed"
    case "cancelled": return "cancelled"
    case "refusal": return "failed"
    default: return "interrupted"
  }
}

// Same shape as OpenCode's own subagent completion notice, so the parent reads an agy-run subagent like any other.
export function backgroundResult(summary: TurnSummary, body: string): string {
  const attributes = `sessionID=${JSON.stringify(summary.sessionID)} state="${backgroundState(summary.outcome)}" description=${JSON.stringify(summary.description)}`
  return `<background-result kind="subagent" ${attributes}>\n${body}\n</background-result>`
}

const capped = (items: readonly string[]): string => (items.length > LIST_LIMIT ? `${items.slice(0, LIST_LIMIT).join(", ")}, and ${items.length - LIST_LIMIT} more` : items.join(", "))

export class TurnLog {
  private readonly reply: string[] = []
  private readonly calls = new Map<string, ToolCallState>()
  private readonly denials: string[] = []

  constructor(private readonly cwd: string) {}

  record(update: Record<string, unknown>): void {
    switch (update.sessionUpdate) {
      case "agent_message_chunk":
        if (isRecord(update.content) && update.content.type === "text" && typeof update.content.text === "string") this.reply.push(update.content.text)
        return
      case "tool_call":
      case "tool_call_update":
        this.recordToolCall(update)
        return
      default:
        return
    }
  }

  deny(check: PermissionCheck, reason: string): void {
    this.denials.push(`${check.action} ${check.resources.map((resource) => this.display(resource)).join(" ")} (${reason})`)
  }

  render(summary: TurnSummary): string {
    return [
      `<agy sessionID=${JSON.stringify(summary.sessionID)} description=${JSON.stringify(summary.description)}>`,
      `status: ${statusLine(summary.outcome)}`,
      ...this.activity(),
      "reply:",
      this.replyText(),
      "</agy>",
      `Continue this Antigravity conversation by calling agy with sessionID "${summary.sessionID}".`,
    ].join("\n")
  }

  subagentMessage(outcome: TurnOutcome): string {
    const note = outcomeNote(outcome)
    const extra = [...(note === undefined ? [] : [note]), ...this.activity()]
    return extra.length === 0 ? this.replyText() : [this.replyText(), "", ...extra].join("\n")
  }

  private replyText(): string {
    const reply = this.reply.join("").trim()
    return reply === "" ? "(no reply text)" : reply
  }

  private activity(): string[] {
    const calls = [...this.calls.values()]
    const done = (kinds: readonly string[]) => calls.filter((call) => call.status === "completed" && kinds.includes(call.kind))
    const edited = [...new Set(done(["edit", "delete", "move"]).flatMap((call) => call.paths.map((path) => this.display(path))))]
    const ran = done(["execute"]).map((call) => call.command ?? call.title)
    const failed = calls.filter((call) => call.status === "failed").map((call) => `${call.name} ${call.title}`)
    const lines: string[] = []
    if (edited.length > 0) lines.push(`edited: ${capped(edited)}`)
    if (ran.length > 0) lines.push(`ran: ${capped(ran)}`)
    if (this.denials.length > 0) lines.push(`denied by your permission rules: ${capped(this.denials)}`)
    if (failed.length > 0) lines.push(`failed tool calls: ${capped(failed)}`)
    return lines
  }

  private recordToolCall(update: Record<string, unknown>): void {
    const id = text(update.toolCallId)
    if (id === undefined) return
    const previous = this.calls.get(id)
    const paths = locationPaths(update)
    this.calls.set(id, {
      name: text(update.name) ?? previous?.name ?? "tool",
      kind: text(update.kind) ?? previous?.kind ?? "other",
      title: text(update.title) ?? previous?.title ?? "",
      status: text(update.status) ?? previous?.status ?? "pending",
      paths: paths.length > 0 ? paths : (previous?.paths ?? []),
      command: text(rawInput(update).CommandLine) ?? previous?.command,
    })
  }

  private display(path: string): string {
    if (!isAbsolute(path)) return path
    const inside = relative(this.cwd, path)
    return inside === "" || inside.startsWith("..") ? path : inside
  }
}
