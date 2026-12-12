import { basename, join, resolve } from "node:path"
import type { Plugin } from "@opencode/plugin"
import type { SessionPrompt } from "@opencode/plugin/promise/session"
import { getPlanChecklist, getWorkForSession, resolveBoulderPlanPathForWork } from "../omo/core.generated.js"
import { isRecord, omoLogger } from "../omo/shared.ts"
import { continuationIntent } from "./continuation-intent.ts"

const CONTINUATION_LIMIT = 8
const CONTINUATION_SOURCE = "omo-ulw-execute-continuation"
export const SESSION_ID_PREFIX = "opencode2:"

type ContinuationTurn = {
  readonly target?: string
  selection?: string
  consecutive: number
  signature?: string
}

type SessionAPI = Plugin.Context["session"]
type Prompt = Pick<SessionPrompt, "prompt" | "metadata"> & { readonly sessionID: string }
type ContinuationContext = {
  readonly location: { readonly directory: string }
  readonly event: Plugin.Context["event"]
  readonly session: {
    readonly hook: (name: "prompt", callback: (event: Prompt) => void) => Promise<unknown>
    readonly get: (...args: Parameters<SessionAPI["get"]>) => Promise<{ readonly parentID?: string }>
    readonly synthetic: (...args: Parameters<SessionAPI["synthetic"]>) => Promise<unknown>
  }
}

function matchesPlanTarget(directory: string, target: string, work: { readonly plan_name: string; readonly active_plan: string }): boolean {
  if (target.includes("/")) return resolve(directory, target) === resolve(directory, work.active_plan)
  return target === work.plan_name || target === basename(work.active_plan) || target === basename(work.active_plan, ".md")
}

function renderDirective(input: {
  planName: string
  planPath: string
  boulderPath: string
  ledgerPath: string
  checklist: ReturnType<typeof getPlanChecklist>
  worktreePath: string | null
  sessionId: string
}): string {
  const { completed, blocked, remaining, total, nextTaskLabel } = input.checklist
  const next = remaining > 0
    ? `First open row: ${nextTaskLabel}. Respect dependencies, verify the next eligible work and record its outcome. Do not retry blocked rows without new evidence.`
    : blocked > 0
      ? "No open rows remain. Pause this work and report each blocked row and its missing evidence. Do not mark the plan complete or publish it."
      : "Reconcile the final evidence and finish the authorized delivery. Mark the work completed only if the requested outcome is verified."
  return [
    "<omo-ulw-execute-continuation>",
    "Resume ulw-execute from the plan and ledger. This notice grants no new permissions.",
    `- Plan: \`${input.planName}\``,
    `- Plan file: \`${input.planPath}\``,
    `- Boulder state: \`${input.boulderPath}\``,
    `- Tasks: ${completed}/${total} verified, ${blocked} blocked, ${remaining} open`,
    `- Ledger: \`${input.ledgerPath}\``,
    `- Your session id in boulder.json: ${input.sessionId}`,
    ...(input.worktreePath === null ? [] : [`- Worktree for implementation and checks: \`${input.worktreePath}\``]),
    next,
    "Local work stays local. An explicit --make-pr stops at the PR URL; only --ship or separate user authorization permits merging after required checks.",
    "</omo-ulw-execute-continuation>",
  ].join("\n")
}

export async function registerUlwExecuteContinuation(ctx: ContinuationContext): Promise<() => void> {
  const directory = ctx.location.directory
  const turns = new Map<string, ContinuationTurn>()

  await ctx.session.hook("prompt", (event) => {
    if (typeof event.metadata?.source === "string") return
    const attached = event.prompt.skills?.some((skill) => skill.id === "ulw-execute" && skill.mention === undefined) ?? false
    const intent = continuationIntent(event.prompt.text, attached)
    // An ordinary prompt can start new work, but cannot inherit an existing Boulder registration.
    if (intent.kind === "execute") {
      turns.set(event.sessionID, { consecutive: 0, target: intent.target })
    } else if (intent.kind === "other" && getWorkForSession(directory, `${SESSION_ID_PREFIX}${event.sessionID}`) === null) {
      turns.set(event.sessionID, { consecutive: 0 })
    } else {
      turns.delete(event.sessionID)
    }
  })

  const continueIfPlanned = async (sessionID: string): Promise<void> => {
    const turn = turns.get(sessionID)
    if (turn === undefined || turn.consecutive >= CONTINUATION_LIMIT) return
    const session = await ctx.session.get({ sessionID }).catch((error: unknown) => {
      // A session removed right after its run (a finished memory reflection or dream) has nothing left to continue.
      if (isRecord(error) && error._tag === "Session.NotFoundError") return undefined
      throw error
    })
    if (turns.get(sessionID) !== turn) return
    if (session === undefined || session.parentID !== undefined) {
      turns.delete(sessionID)
      return
    }
    const boulderId = `${SESSION_ID_PREFIX}${sessionID}`
    const { target } = turn
    const work = getWorkForSession(directory, boulderId, target === undefined ? undefined : (entry) => matchesPlanTarget(directory, target, entry))
    if (work === null || (work.status !== undefined && work.status !== "active")) {
      turns.delete(sessionID)
      return
    }
    if (target !== undefined) {
      const selection = JSON.stringify([work.work_id, resolve(directory, work.active_plan)])
      if (turn.selection !== undefined && turn.selection !== selection) {
        turns.delete(sessionID)
        return
      }
      turn.selection = selection
    }
    const planPath = resolveBoulderPlanPathForWork(directory, work)
    const checklist = getPlanChecklist(planPath)
    if (checklist.total <= 0) {
      turns.delete(sessionID)
      return
    }
    const signature = JSON.stringify([work.work_id, planPath, checklist])
    if (turn.signature === signature) return
    turn.signature = signature
    turn.consecutive += 1
    await ctx.session.synthetic({
      sessionID,
      text: renderDirective({
        planName: work.plan_name,
        planPath,
        boulderPath: join(directory, ".omo", "boulder.json"),
        ledgerPath: join(directory, ".omo", "ulw-execute", "ledger.jsonl"),
        checklist,
        worktreePath: work.worktree_path ?? null,
        sessionId: boulderId,
      }),
      description: "ulw-execute continuation",
      metadata: { source: CONTINUATION_SOURCE },
      resume: true,
    })
  }

  const controller = new AbortController()
  void (async () => {
    // OpenCode 2.1.4 ends a run with `session.execution.succeeded` (or `failed`/`interrupted`) and emits no
    // `session.idle`, so only a run that finished cleanly is continued.
    for await (const event of ctx.event.subscribe({ signal: controller.signal })) {
      if (event.type === "session.execution.interrupted" && event.data.reason === "user") turns.delete(event.data.sessionID)
      if (event.type !== "session.execution.succeeded") continue
      await continueIfPlanned(event.data.sessionID).catch((error: unknown) => omoLogger.warn("ulw-execute continuation failed", error))
    }
  })().catch((error: unknown) => {
    if (!controller.signal.aborted) omoLogger.warn("ulw-execute continuation subscription stopped", error)
  })
  return () => controller.abort()
}
