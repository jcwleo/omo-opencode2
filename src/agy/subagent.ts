import type { Plugin } from "@opencode/plugin"
import { workerInstructions } from "../agents/index.ts"
import { isRecord, omoLogger } from "../omo/shared.ts"
import { AgyBusyError, AgyError, errorText, type AgyRun, type AgyRunner } from "./run.ts"
import { backgroundResult, backgroundState } from "./turn.ts"

const SUBAGENT_TOOL = "subagent"
const LINK_PREFIX = "agy-subagent/"

type SubagentCall = { readonly agent: string; readonly description: string; readonly prompt: string; readonly sessionID: string | undefined }
type ChildLink = { readonly agySessionID: string; readonly agent: string; readonly model: string }
type Target = { readonly agent: string; readonly model: string; readonly link: ChildLink | undefined }
/** One task handed to Antigravity: `task`, `startedAt`, then `reply`, `finishedAt`, and on failure `error`. */
type Round = Readonly<Record<string, string | number>>
type Metadata = NonNullable<Parameters<Plugin.Context["session"]["update"]>[0]["metadata"]>

function parseRounds(metadata: unknown): Round[] {
  const rounds = isRecord(metadata) && Array.isArray(metadata.rounds) ? metadata.rounds : []
  return rounds.flatMap((round: unknown): Round[] =>
    isRecord(round) && typeof round.task === "string"
      ? [Object.fromEntries(Object.entries(round).filter((entry): entry is [string, string | number] => typeof entry[1] === "string" || typeof entry[1] === "number"))]
      : [],
  )
}

function parseCall(input: unknown): SubagentCall | undefined {
  if (!isRecord(input) || typeof input.agent !== "string" || typeof input.prompt !== "string") return undefined
  return {
    agent: input.agent,
    description: typeof input.description === "string" ? input.description : input.agent,
    prompt: input.prompt,
    sessionID: typeof input.sessionID === "string" ? input.sessionID : undefined,
  }
}

function parseLink(value: unknown): ChildLink | undefined {
  if (!isRecord(value) || typeof value.agySessionID !== "string" || !value.agySessionID || typeof value.agent !== "string" || !value.agent || typeof value.model !== "string" || !value.model) return undefined
  return { agySessionID: value.agySessionID, agent: value.agent, model: value.model }
}

// Wraps OpenCode's `subagent` tool: a call to an agent routed to agy, or a follow-up to a child session it started,
// runs through Antigravity behind a real child session; every other call goes to the original tool unchanged.
export async function registerAgySubagents(ctx: Plugin.Context, runner: AgyRunner, routes: ReadonlyMap<string, string>): Promise<void> {
  const active = new Set<string>()
  const writes = new Map<string, Promise<void>>()
  const targetFor = async (call: SubagentCall): Promise<Target | undefined> => {
    if (call.sessionID !== undefined) {
      const stored = parseLink(await ctx.storage.get(`${LINK_PREFIX}${call.sessionID}`))
      if (stored !== undefined) return { agent: stored.agent, model: stored.model, link: stored }
      const child = await ctx.session.get({ sessionID: call.sessionID })
      if (!isRecord(child.metadata) || child.metadata.via !== "agy") return undefined
      const link = parseLink({ ...child.metadata, agent: child.metadata.agyAgent ?? child.agent })
      if (link === undefined) throw new AgyError(`agy child ${call.sessionID} has no recoverable follow-up link; it cannot resume on OpenCode`)
      return { agent: link.agent, model: link.model, link }
    }
    const model = routes.get(call.agent)
    return model === undefined ? undefined : { agent: call.agent, model, link: undefined }
  }

  const rolePrompt = async (target: Target): Promise<string> => {
    const agent = (await ctx.agent.get({ agentID: target.agent })).data
    return [agent.system, workerInstructions(target.agent, target.model)].filter(Boolean).join("\n\n")
  }

  // The child session never runs in OpenCode, so a message added to it would wait in its inbox until some later prompt
  // ran it on the agent's OpenCode model. Antigravity's progress lives in the session's metadata instead, which
  // dashboards such as omonitor read; every write carries the whole record.
  const record = async (sessionID: string, change: (metadata: Metadata) => Metadata | undefined): Promise<void> => {
    const pending = (writes.get(sessionID) ?? Promise.resolve()).then(async () => {
      const { metadata } = await ctx.session.get({ sessionID })
      const next = change(metadata ?? {})
      if (next !== undefined) await ctx.session.update({ sessionID, metadata: next })
    }).catch((error: unknown) => omoLogger.warn(`agy state for ${sessionID} was not recorded`, errorText(error)))
    writes.set(sessionID, pending)
    await pending
    if (writes.get(sessionID) === pending) writes.delete(sessionID)
  }

  await ctx.tool.transform((editor) => {
    editor.update(SUBAGENT_TOOL, (tool) => {
      const original = tool.execute
      tool.execute = async (input, context) => {
        const call = parseCall(input)
        const target = call === undefined ? undefined : await targetFor(call)
        if (call === undefined || target === undefined) return original(input, context)
        // The original tool checks the caller's `subagent` rules itself, so a rerouted call has to check them here.
        await ctx.permission.assert({ sessionID: context.sessionID, agent: context.agent, action: SUBAGENT_TOOL, resources: [target.agent], source: { type: "tool", messageID: context.messageID, id: context.id } })

        const childID = call.sessionID ?? (await ctx.session.create({ parentID: context.sessionID, agent: target.agent, title: call.description, metadata: { via: "agy", model: target.model } })).id
        const systemPrompt = target.link === undefined ? await rolePrompt(target) : undefined
        if (active.has(childID)) throw new AgyBusyError(`agy child ${childID} is still running; continue it after its report arrives`)
        active.add(childID)
        const round = { id: crypto.randomUUID(), task: call.prompt, startedAt: Date.now() }
        const recordRound = (agySessionID: string, state: string, entry: Round): Promise<void> =>
          record(childID, (metadata) => {
            const rounds = parseRounds(metadata)
            const index = rounds.findIndex((previous) => previous.id === round.id)
            if (index === -1) rounds.push(entry)
            else rounds[index] = entry
            return { ...metadata, via: "agy", model: target.model, agyAgent: target.agent, agySessionID, state, rounds }
          })

        let run: AgyRun
        try {
          run = await runner.start({
            prompt: call.prompt,
            model: target.model,
            resume: target.link?.agySessionID,
            systemPrompt: systemPrompt === "" ? undefined : systemPrompt,
            rules: { sessionID: childID, agent: target.agent },
          })
        } catch (error) {
          try {
            if (target.link !== undefined) {
              if (!(error instanceof AgyBusyError)) {
                const failed = { ...round, finishedAt: Date.now(), state: "failed", error: errorText(error) }
                await recordRound(target.link.agySessionID, "failed", failed)
              }
              throw error
            }
            await ctx.session.remove({ sessionID: childID })
            omoLogger.warn(`agy could not start ${target.agent}, so it runs on its model chain`, errorText(error))
            return original(input, context)
          } finally {
            active.delete(childID)
          }
        }
        if (target.link === undefined) {
          await ctx.storage.set(`${LINK_PREFIX}${childID}`, { agySessionID: run.sessionID, agent: target.agent, model: target.model })
            .catch((error: unknown) => omoLogger.warn(`agy follow-up link for ${childID} was not saved`, errorText(error)))
        }
        await recordRound(run.sessionID, "running", round)

        void run.done
          .then(async ({ outcome, log }) => {
            const message = log.subagentMessage(outcome)
            const state = backgroundState(outcome)
            const finished: Round = { ...round, state, reply: message, finishedAt: Date.now(), ...(outcome.kind === "failed" ? { error: outcome.error } : { stopReason: outcome.stopReason }) }
            await recordRound(run.sessionID, state, finished)
            return { outcome, message }
          })
          .finally(() => active.delete(childID))
          .then(async ({ outcome, message }) => {
            await ctx.session.synthetic({
              sessionID: context.sessionID,
              text: backgroundResult({ sessionID: childID, description: call.description, outcome }, message),
              description: call.description,
              metadata: { source: "omo-agy-subagent", agySessionID: run.sessionID },
              resume: true,
            }).catch(async (error: unknown) => {
              await record(childID, (metadata) => {
                const rounds = parseRounds(metadata)
                const index = rounds.findIndex((previous) => previous.id === round.id)
                if (index === -1) return undefined
                rounds[index] = { ...rounds[index], deliveryError: errorText(error) }
                return { ...metadata, rounds }
              })
              throw error
            })
          })
          .catch((error: unknown) => omoLogger.warn(`agy subagent report for ${childID} was not delivered`, errorText(error)))

        return {
          output: {
            sessionID: childID,
            status: "running",
            output: `The subagent is working in the background on Antigravity (${target.model}) (sessionID: ${childID}). You will receive a <background-result kind="subagent"> message when it finishes. Do not sleep, poll, or duplicate its work; to continue it later, call subagent again with this sessionID after that message arrives.`,
          },
        }
      }
    })
  })
}
