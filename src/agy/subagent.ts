import type { Plugin } from "@opencode/plugin"
import { categoryAppendFor } from "../agents/index.ts"
import { isRecord, omoLogger } from "../omo/shared.ts"
import { errorText, type AgyRunner } from "./run.ts"
import { backgroundResult, backgroundState } from "./turn.ts"

const SUBAGENT_TOOL = "subagent"
const LINK_PREFIX = "agy-subagent/"

type SubagentCall = { readonly agent: string; readonly description: string; readonly prompt: string; readonly sessionID: string | undefined }
type ChildLink = { readonly agySessionID: string; readonly agent: string; readonly model: string }
type Target = { readonly agent: string; readonly model: string; readonly link: ChildLink | undefined }
/** One task handed to Antigravity: `task`, `startedAt`, then `reply`, `finishedAt`, and on failure `error`. */
type Round = Readonly<Record<string, string | number>>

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
  if (!isRecord(value) || typeof value.agySessionID !== "string" || typeof value.agent !== "string" || typeof value.model !== "string") return undefined
  return { agySessionID: value.agySessionID, agent: value.agent, model: value.model }
}

// Wraps OpenCode's `subagent` tool: a call to an agent routed to agy, or a follow-up to a child session it started,
// runs through Antigravity behind a real child session; every other call goes to the original tool unchanged.
export async function registerAgySubagents(ctx: Plugin.Context, runner: AgyRunner, routes: ReadonlyMap<string, string>): Promise<void> {
  const targetFor = async (call: SubagentCall): Promise<Target | undefined> => {
    if (call.sessionID !== undefined) {
      const link = parseLink(await ctx.storage.get(`${LINK_PREFIX}${call.sessionID}`))
      return link === undefined ? undefined : { agent: link.agent, model: link.model, link }
    }
    const model = routes.get(call.agent)
    return model === undefined ? undefined : { agent: call.agent, model, link: undefined }
  }

  const rolePrompt = async (target: Target): Promise<string> => {
    const agent = (await ctx.agent.get({ agentID: target.agent })).data
    return [agent.system, categoryAppendFor(target.agent, target.model)].filter((part): part is string => part !== undefined && part !== "").join("\n\n")
  }

  // The child session never runs in OpenCode, so a message added to it would wait in its inbox until some later prompt
  // ran it on the agent's OpenCode model. Antigravity's progress lives in the session's metadata instead, which
  // dashboards such as omonitor read; every write carries the whole record.
  const record = (sessionID: string, metadata: Record<string, string | Round[]>): Promise<void> =>
    ctx.session.update({ sessionID, metadata }).catch((error: unknown) => omoLogger.warn(`agy state for ${sessionID} was not recorded`, errorText(error)))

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
        const run = await runner
          .start({
            prompt: call.prompt,
            model: target.model,
            resume: target.link?.agySessionID,
            systemPrompt: systemPrompt === "" ? undefined : systemPrompt,
            rules: { sessionID: childID, agent: target.agent },
          })
          .catch(async (error: unknown) => {
            // A new call agy cannot start (signed out, unknown model) runs on the agent's OpenCode chain instead; a
            // follow-up has no such fallback because its conversation lives in Antigravity.
            if (target.link !== undefined) throw error
            await ctx.session.remove({ sessionID: childID })
            omoLogger.warn(`agy could not start ${target.agent}, so it runs on its model chain`, errorText(error))
            return undefined
          })
        if (run === undefined) return original(input, context)
        if (target.link === undefined) await ctx.storage.set(`${LINK_PREFIX}${childID}`, { agySessionID: run.sessionID, agent: target.agent, model: target.model })
        const earlier = target.link === undefined ? [] : parseRounds((await ctx.session.get({ sessionID: childID })).metadata)
        const round: Round = { task: call.prompt, startedAt: Date.now() }
        const base = { via: "agy", model: target.model, agySessionID: run.sessionID }
        await record(childID, { ...base, state: "running", rounds: [...earlier, round] })

        void run.done
          .then(async ({ outcome, log }) => {
            const message = log.subagentMessage(outcome)
            const finished: Round = { ...round, reply: message, finishedAt: Date.now(), ...(outcome.kind === "failed" ? { error: outcome.error } : {}) }
            await record(childID, { ...base, state: backgroundState(outcome), rounds: [...earlier, finished] })
            await ctx.session.synthetic({
              sessionID: context.sessionID,
              text: backgroundResult({ sessionID: childID, description: call.description, outcome }, message),
              description: call.description,
              metadata: { source: "omo-agy-subagent", agySessionID: run.sessionID },
              resume: true,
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
