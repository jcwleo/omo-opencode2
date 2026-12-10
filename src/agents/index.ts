import { Agent, Model, Provider, type Plugin } from "@opencode/plugin"
import { isRecord } from "../omo/shared.ts"
import { categoryPromptAppend } from "../prompts/model-variants.generated.js"
import type { AgentDefinition } from "./definitions.ts"
import routing from "./routing.generated.json"

export type FallbackRung = { readonly providers: readonly string[]; readonly model: string; readonly variant?: string }
type AvailableModel = { readonly providerID: string; readonly id: string; readonly variants: readonly { readonly id: string }[] }
export type ModelChoice = { readonly providerID: string; readonly id: string; readonly variant?: string }

const AGENT_CHAINS: Readonly<Record<string, readonly FallbackRung[]>> = Object.fromEntries(
  [...Object.entries(routing.agents), ...Object.entries(routing.categories)].map(([id, entry]) => [id, entry.chain]),
)

const CATEGORY_AGENT_PREFIX = "omo/"
const CATEGORY_AGENT_IDS: ReadonlySet<string> = new Set(Object.keys(routing.categories))

export function parseModelChoice(value: string): ModelChoice {
  const match = value.match(/^([^/#]+)\/([^#]+)(?:#(.+))?$/)
  if (match === null || match[1] === undefined || match[2] === undefined) throw new Error(`model "${value}" is not provider/model[#variant]`)
  return { providerID: match[1], id: match[2], ...(match[3] === undefined ? {} : { variant: match[3] }) }
}

export function resolveChain(chain: readonly FallbackRung[], available: readonly AvailableModel[]): ModelChoice | undefined {
  for (const rung of chain) {
    for (const providerID of rung.providers) {
      const model = available.find((candidate) => candidate.providerID === providerID && candidate.id === rung.model)
      if (model === undefined) continue
      const variant = model.variants.some((candidate) => candidate.id === rung.variant) ? rung.variant : undefined
      return { providerID, id: model.id, ...(variant === undefined ? {} : { variant }) }
    }
  }
  return undefined
}

// `agy/<agy model id>` runs the agent through the Antigravity CLI (src/agy/subagent.ts) instead of an OpenCode model,
// so it is no model override: the agent keeps its fallback chain for when agy is unavailable.
const AGY_PROVIDER = "agy"
const AGY_MODEL_PREFIX = `${AGY_PROVIDER}/`

// deep-low and unspecified-low became omo/standard, deep-high and unspecified-high omo/deep; a `models` entry written
// for an old lane still applies to the lane that replaced it, unless the new id has its own entry.
const RENAMED_LANES: Readonly<Record<string, string>> = {
  "omo/deep-low": "omo/standard",
  "omo/unspecified-low": "omo/standard",
  "omo/deep-high": "omo/deep",
  "omo/unspecified-high": "omo/deep",
}

function withRenamedLanes(models: Readonly<Record<string, unknown>>): Record<string, unknown> {
  const current = Object.entries(models).filter(([agentId]) => RENAMED_LANES[agentId] === undefined)
  const renamed = Object.entries(models).flatMap(([agentId, value]): [string, unknown][] => {
    const lane = RENAMED_LANES[agentId]
    return lane === undefined || Object.hasOwn(models, lane) ? [] : [[lane, value]]
  })
  return Object.fromEntries([...renamed, ...current])
}

function modelsOption(options: Readonly<Record<string, unknown>>): Record<string, unknown> {
  return isRecord(options.models) ? withRenamedLanes(options.models) : {}
}

function readModelOverrides(options: Readonly<Record<string, unknown>>): Map<string, ModelChoice> {
  const raw = options.models
  if (raw === undefined) return new Map()
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw new Error("plugin option `models` must map agent ids to provider/model[#variant]")
  return new Map(
    Object.entries(modelsOption(options)).flatMap(([agentId, value]): [string, ModelChoice][] => {
      if (typeof value !== "string") throw new Error(`plugin option models.${agentId} must be a string`)
      return value.startsWith(AGY_MODEL_PREFIX) ? [] : [[agentId, parseModelChoice(value)]]
    }),
  )
}

// An agent runs on agy when its `models` value is `agy/<id>`, or, without a `models` value, when an agy rung leads its
// chain. `resolveChain` never matches an agy rung, so a later one is inert.
export function readAgyRoutes(options: Readonly<Record<string, unknown>>): Map<string, string> {
  const raw = modelsOption(options)
  const routes = new Map<string, string>()
  for (const [agentId, chain] of Object.entries(AGENT_CHAINS)) {
    const lead = chain[0]
    if (raw[agentId] === undefined && lead !== undefined && lead.providers.includes(AGY_PROVIDER)) routes.set(agentId, lead.model)
  }
  for (const [agentId, model] of readConfiguredAgyRoutes(options)) routes.set(agentId, model)
  return routes
}

/** Only the routes the user wrote as `agy/<id>` in `models`, without the chains' leading agy rungs. */
export function readConfiguredAgyRoutes(options: Readonly<Record<string, unknown>>): Map<string, string> {
  const raw = modelsOption(options)
  return new Map(
    Object.entries(raw).flatMap(([agentId, value]): [string, string][] =>
      typeof value === "string" && value.startsWith(AGY_MODEL_PREFIX) ? [[agentId, value.slice(AGY_MODEL_PREFIX.length)]] : [],
    ),
  )
}

export function categoryAppendFor(agentId: string, modelId: string): string | undefined {
  const append = CATEGORY_AGENT_IDS.has(agentId) ? categoryPromptAppend(agentId.slice(CATEGORY_AGENT_PREFIX.length), modelId) : undefined
  return append === "" ? undefined : append
}

async function resolveAgentModels(
  ctx: Plugin.Context,
  overrides: ReadonlyMap<string, ModelChoice>,
  chains: Readonly<Record<string, readonly FallbackRung[]>>,
): Promise<Map<string, ModelChoice>> {
  const available = (await ctx.model.list()).data
  const resolved = new Map<string, ModelChoice>()
  for (const [agentId, chain] of Object.entries(chains)) {
    const choice = overrides.get(agentId) ?? resolveChain(chain, available)
    if (choice !== undefined) resolved.set(agentId, choice)
  }
  return resolved
}

function wildcardMatches(pattern: string, value: string): boolean {
  const source = pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".")
  return new RegExp(`^${source}$`).test(value)
}

// Last match wins: every skill is denied when the latest rule covering all skills denies them and no later rule
// allows or asks for a particular one.
function deniesEverySkill(rules: readonly { readonly action: string; readonly resource: string; readonly effect: string }[]): boolean {
  let denied = false
  for (const rule of rules) {
    if (!wildcardMatches(rule.action, "skill")) continue
    if (rule.resource === "*") denied = rule.effect === "deny"
    else if (rule.effect !== "deny") denied = false
  }
  return denied
}

// OpenCode's own subagents that the omo agents replace: `explore` by `omo/explore`, `general` by the category lanes.
const REPLACED_BUILTIN_SUBAGENTS = ["general", "explore"]
const BUILD_AGENT_ID = "build"
const SISYPHUS_AGENT_ID = "sisyphus"

export async function registerAgentRouting(
  ctx: Plugin.Context,
  definitions: readonly AgentDefinition[],
  options: { readonly removeBuiltinSubagents: boolean; readonly sisyphus: boolean },
): Promise<() => void> {
  const defined = definitions.map((definition) => definition.id).sort()
  const routed = Object.keys(AGENT_CHAINS).sort()
  if (defined.join("\n") !== routed.join("\n")) throw new Error(`agents/omo (${defined.join(", ")}) and routing.generated.json (${routed.join(", ")}) disagree; every agent needs both a md file and a routing chain`)
  const overrides = readModelOverrides(ctx.options)
  let resolved = await resolveAgentModels(ctx, overrides, AGENT_CHAINS)

  // Plugin transforms run before the config layer, so a user's `agents.<id>` entry still overrides these fields and its
  // permission rules land after the ones registered here.
  await ctx.agent.transform((editor) => {
    for (const definition of definitions) {
      editor.update(definition.id, (agent) => {
        agent.mode = "subagent"
        agent.description = definition.description
        if (definition.system !== undefined) agent.system = definition.system
        agent.permissions = [...agent.permissions, ...definition.permissions]
      })
    }
    if (options.removeBuiltinSubagents) for (const id of REPLACED_BUILTIN_SUBAGENTS) editor.remove(id)
    const build = editor.get(BUILD_AGENT_ID)
    if (options.sisyphus && build !== undefined) {
      const { id: _id, name: _name, ...settings } = structuredClone(build)
      editor.update(SISYPHUS_AGENT_ID, (agent) => {
        Object.assign(agent, settings, { name: Agent.Name.make("Sisyphus") })
      })
      // Hidden rather than removed, so sessions that already run on `build` keep resolving it.
      editor.update(BUILD_AGENT_ID, (agent) => {
        agent.hidden = true
      })
      editor.default(SISYPHUS_AGENT_ID)
    }
    for (const [agentId, choice] of resolved) {
      editor.update(agentId, (agent) => {
        if (agent.model !== undefined) return
        agent.model = {
          providerID: Provider.ID.make(choice.providerID),
          id: Model.ID.make(choice.id),
          ...(choice.variant === undefined ? {} : { variant: Model.VariantID.make(choice.variant) }),
        }
      })
    }
  })

  await ctx.session.hook("context", (event) => {
    const append = categoryAppendFor(event.agent, event.model.id)
    if (append !== undefined) event.system.push({ type: "text", text: append })
  })

  // OpenCode 2.2 appends `skill browser deny` to every agent, which keeps the `skill` tool listed for an agent whose
  // rules deny every skill (omo/explore and the other read-only agents); drop the tool those agents can never use.
  const omoAgentIds: ReadonlySet<string> = new Set(defined)
  await ctx.session.hook("context", async (event) => {
    if (!omoAgentIds.has(event.agent) || event.tools.skill === undefined) return
    const agent = (await ctx.agent.get({ agentID: event.agent })).data
    if (deniesEverySkill(agent.permissions)) delete event.tools.skill
  })

  const controller = new AbortController()
  void (async () => {
    for await (const event of ctx.event.subscribe({ signal: controller.signal })) {
      if (event.type !== "model.updated") continue
      resolved = await resolveAgentModels(ctx, overrides, AGENT_CHAINS)
      await ctx.agent.reload()
    }
  })().catch((error: unknown) => {
    if (!controller.signal.aborted) console.error("[omo-opencode2] model.updated subscription stopped", error)
  })
  return () => controller.abort()
}
