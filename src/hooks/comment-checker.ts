import type { Plugin } from "@opencode/plugin"
import {
  COMMENT_CHECKER_FEEDBACK_HEADER,
  defaultRunCommentChecker,
  downloadSenpiCommentCheckerBinary,
  extractApplyPatchEdits,
  resolveSenpiCommentCheckerBinary,
  type CommentCheckerHookInput,
} from "../omo/core.generated.js"
import { appendToolText, isRecord, omoLogger } from "../omo/shared.ts"
import { absolutePath, MUTATION_TOOLS } from "./mutated-files.ts"

type CheckTarget = { readonly filePath: string; readonly toolName: string; readonly toolInput: CommentCheckerHookInput["tool_input"] }

const COMMENT_GUIDANCE = `Match the surrounding code's comment style and density. Keep useful explanations of intent, constraints, API documentation and test structure. Omit redundant narration.

{{comments}}`

type Comment = { readonly record: string; readonly text: string }
type FileFindings = {
  lastWriteContent?: string
  comments?: readonly Comment[]
  readonly opaqueReports: Set<string>
}
type TurnFindings = { readonly userMessageID?: string; readonly files: Map<string, FileFindings> }

// Read the checker's finding records, not source syntax. Other checker formats fall back to exact-message deduplication.
function commentBlock(message: string): { readonly body: string; readonly comments: readonly Comment[] } | undefined {
  const body = /(?:^|\n)<comments file="[^\n]*">\n([\s\S]+)\n<\/comments>$/.exec(message)?.[1]
  if (body === undefined) return
  const comments: Comment[] = []
  for (const record of body.split(/\n(?=\t<comment line-number="\d+">)/)) {
    const text = /^\t<comment line-number="\d+">([\s\S]*)<\/comment>$/.exec(record)?.[1]
    if (text === undefined) return
    comments.push({ record, text })
  }
  return { body, comments }
}

function withoutComments(comments: readonly Comment[], previous: readonly Comment[]): readonly Comment[] {
  const remaining = new Map<string, number>()
  for (const { text } of previous) remaining.set(text, (remaining.get(text) ?? 0) + 1)
  return comments.filter(({ text }) => {
    const count = remaining.get(text) ?? 0
    if (count === 0) return true
    remaining.set(text, count - 1)
    return false
  })
}

// The checker finds nothing in an `apply_patch` call that carries only a path, so each patched file is
// checked as the write (added file) or edit (before -> after) it amounts to.
function checkTargets(tool: string, input: Record<string, unknown>, metadata: unknown, directory: string): CheckTarget[] {
  if (tool === "patch") {
    return extractApplyPatchEdits(metadata, input).map((edit) => {
      const filePath = absolutePath(directory, edit.filePath)
      const after = edit.after ?? ""
      return edit.before === undefined || edit.before === ""
        ? { filePath, toolName: "write", toolInput: { file_path: filePath, content: after } }
        : { filePath, toolName: "edit", toolInput: { file_path: filePath, old_string: edit.before, new_string: after } }
    })
  }
  if (typeof input.path !== "string" || input.path.length === 0) return []
  const filePath = absolutePath(directory, input.path)
  if (tool === "write" && typeof input.content === "string") return [{ filePath, toolName: "write", toolInput: { file_path: filePath, content: input.content } }]
  if (tool === "edit" && typeof input.oldString === "string" && typeof input.newString === "string") {
    return [{ filePath, toolName: "edit", toolInput: { file_path: filePath, old_string: input.oldString, new_string: input.newString } }]
  }
  return []
}

export async function registerCommentChecker(ctx: Plugin.Context): Promise<void> {
  const directory = ctx.location.directory
  const canDownload = ctx.options.commentCheckerDownload === true
  const turns = new Map<string, TurnFindings>()
  let binary: Promise<string | null> | undefined
  let inert = false

  await ctx.session.hook("context", (event) => {
    if (inert) return
    // Context also runs between tool steps. Use the delivered user message, not a queued prompt.
    const userMessageID = event.messages.findLast((message) => message.role === "user")?.id
    if (userMessageID !== undefined && userMessageID !== turns.get(event.sessionID)?.userMessageID) {
      turns.set(event.sessionID, { userMessageID, files: new Map() })
    }
  })

  await ctx.tool.hook("execute.after", async (event) => {
    if (inert || event.status !== "completed" || !MUTATION_TOOLS.has(event.tool)) return
    const input = isRecord(event.input) ? event.input : {}
    const targets = checkTargets(event.tool, input, event.result.metadata, directory)
    if (targets.length === 0) return

    const turn = turns.get(event.sessionID) ?? { files: new Map<string, FileFindings>() }
    turns.set(event.sessionID, turn)
    binary ??= (async () => {
      const found = resolveSenpiCommentCheckerBinary() ?? (canDownload ? await downloadSenpiCommentCheckerBinary({ logger: omoLogger }) : null)
      if (found === null) {
        inert = true
        turns.clear()
        if (canDownload) omoLogger.warn("comment-checker binary unavailable; comment checks are off for this server")
      }
      return found
    })()
    const binaryPath = await binary
    if (binaryPath === null) return

    const feedback: string[] = []
    for (const { filePath, toolName, toolInput } of targets) {
      if (inert) break
      const findings: FileFindings = turn.files.get(filePath) ?? { opaqueReports: new Set() }
      turn.files.set(filePath, findings)
      const { content, old_string: before, new_string: after } = toolInput
      if (content === undefined) {
        if (before === after) continue
        delete findings.lastWriteContent
      } else if (findings.lastWriteContent === content) continue

      const hookInput: CommentCheckerHookInput = {
        session_id: event.sessionID,
        tool_name: toolName,
        transcript_path: "",
        cwd: directory,
        hook_event_name: "PostToolUse",
        tool_input: toolInput,
        tool_response: { content: event.result.content },
      }
      const result = await defaultRunCommentChecker({ binaryPath, hookInput, customPrompt: COMMENT_GUIDANCE })
      if (result.failure !== undefined) {
        // A checker that cannot start fails the same way on every edit, so stop re-running it.
        inert = true
        turns.clear()
        omoLogger.warn("comment-checker could not run; comment checks are off for this server", { binaryPath, exitCode: result.failure.exitCode })
        break
      }
      let message = result.message.replace(/\r\n?/g, "\n").trim()
      const block = result.hasComments ? commentBlock(message) : undefined
      const current = result.hasComments ? block?.comments : []
      let baseline = findings.comments
      if (content !== undefined) {
        findings.lastWriteContent = content
        findings.comments = current
      } else {
        baseline = []
        if (before && (block !== undefined || findings.comments?.length)) {
          const old = await defaultRunCommentChecker({
            binaryPath,
            hookInput: { ...hookInput, tool_name: "write", tool_input: { file_path: filePath, content: before } },
            customPrompt: COMMENT_GUIDANCE,
          })
          baseline = old.failure !== undefined ? undefined
            : old.hasComments ? commentBlock(old.message.replace(/\r\n?/g, "\n").trim())?.comments : []
        }
        findings.comments = current === undefined || baseline === undefined
          ? undefined
          : [...withoutComments(findings.comments ?? [], baseline), ...current]
      }
      if (!result.hasComments || message.length === 0) continue

      if (block === undefined) {
        if (findings.opaqueReports.has(message)) continue
        findings.opaqueReports.add(message)
      } else if (baseline?.length) {
        const fresh = withoutComments(block.comments, baseline)
        if (fresh.length === 0) continue
        message = message.replace(block.body, () => fresh.map(({ record }) => record).join("\n"))
      }
      feedback.push(`${COMMENT_CHECKER_FEEDBACK_HEADER} ${filePath}:\n${message}`)
    }
    if (feedback.length > 0) event.result = { ...event.result, content: appendToolText(event.result.content, feedback.join("\n\n")) }
  })
}
