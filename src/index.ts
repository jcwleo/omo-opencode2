import { Plugin } from "@opencode/plugin"
import { registerAgy } from "./agy/index.ts"
import { loadAgentDefinitions } from "./agents/definitions.ts"
import { readAgyRoutes, readConfiguredAgyRoutes, registerAgentRouting } from "./agents/index.ts"
import { registerSkillCommands } from "./commands/index.ts"
import { registerCommentChecker } from "./hooks/comment-checker.ts"
import { registerLspDiagnostics } from "./hooks/lsp-diagnostics.ts"
import { registerPersistent } from "./hooks/persistent.ts"
import { registerUlwExecuteContinuation } from "./hooks/ulw-execute-continuation.ts"
import { registerBuiltinMcps } from "./mcp/index.ts"
import { registerMemory } from "./memory/index.ts"
import { omoLogger } from "./omo/shared.ts"
import { registerPromptHooks } from "./prompts/index.ts"
import { registerMainPrompt } from "./prompts/main-prompt.ts"
import { registerWebResearch } from "./prompts/web-research.ts"
import { INTERNAL_SKILL_IDS } from "./skills/ids.ts"
import { loadSkills, registerSkills, SKILLS_ROOT } from "./skills/index.ts"

export default Plugin.define({
  id: "omo-opencode2",
  async setup(ctx) {
    const enabled = (option: string): boolean => ctx.options[option] !== false
    const limitedModelIds: string[] = []
    if (enabled("gpt62AstraLimits")) limitedModelIds.push("gpt-6.2-astra", "gpt-6.2-astra-fast", "gpt-6.2-astra-ultrafast")
    if (enabled("gpt63AstraLimits")) limitedModelIds.push("gpt-6.3-astra", "gpt-6.3-astra-fast")
    if (enabled("gpt62SolLimits")) limitedModelIds.push("gpt-6.2-sol", "gpt-6.2-sol-fast", "gpt-6.2-sol-ultrafast")
    if (limitedModelIds.length > 0) {
      await ctx.model.transform((editor) => {
        for (const id of limitedModelIds) {
          if (!editor.get("openai", id)) continue
          editor.update("openai", id, (model) => {
            model.limit = { context: 600_000, input: 472_000, output: 128_000 }
          })
        }
      })
    }
    const skills = await loadSkills()
    const publicSkills = skills.filter((skill) => !INTERNAL_SKILL_IDS.has(String(skill.id)))
    if (publicSkills.length === 0) console.warn(`[omo-opencode2] no skills in ${SKILLS_ROOT}; run \`bun run sync:skills\``)
    await registerSkills(ctx, publicSkills)
    await registerPromptHooks(ctx, skills)
    const commands = await registerSkillCommands(ctx, publicSkills)
    const agents = await loadAgentDefinitions()
    const stops = [await registerAgentRouting(ctx, agents, { removeBuiltinSubagents: enabled("removeBuiltinSubagents"), sisyphus: enabled("sisyphus") })]
    if (enabled("persistent") && !(await ctx.command.list()).data.some((command) => command.name === "persistent")) {
      stops.push(await registerPersistent(ctx))
      commands.push("persistent")
    }
    if (enabled("mainPrompt")) await registerMainPrompt(ctx, { editDiagnostics: enabled("lspDiagnostics") })
    await registerWebResearch(ctx)
    const mcps = enabled("mcp") ? await registerBuiltinMcps(ctx) : []
    if (enabled("commentChecker")) await registerCommentChecker(ctx)
    if (enabled("lspDiagnostics")) await registerLspDiagnostics(ctx)
    if (enabled("ulwExecuteContinuation")) stops.push(await registerUlwExecuteContinuation(ctx))
    const agyBinary = enabled("agy") ? Bun.which("agy") : null
    const agyRoutes = readAgyRoutes(ctx.options)
    if (agyBinary !== null) stops.push(await registerAgy(ctx, agyBinary, agyRoutes))
    else {
      const configured = [...readConfiguredAgyRoutes(ctx.options).keys()]
      const reason = enabled("agy") ? "agy is not on the PATH of the OpenCode service" : 'the "agy" option is false'
      if (configured.length > 0) omoLogger.warn(`models sends ${configured.join(", ")} to agy, but ${reason}, so they run on their model chains`)
    }
    const memory = enabled("memory")
      ? await registerMemory(ctx, new Set(skills.map((skill) => String(skill.id))), { reflection: enabled("reflection"), dream: enabled("dream") })
      : undefined
    if (memory !== undefined) stops.push(memory.stop)
    const hooks = ["mainPrompt", "commentChecker", "lspDiagnostics", "ulwExecuteContinuation"].filter(enabled)
    console.log(
      `[omo-opencode2] loaded in OpenCode ${ctx.app.version}: ${agents.length} agents, ${publicSkills.length} skills, ${commands.length} commands, mcp [${mcps.join(", ")}], hooks [${hooks.join(", ")}], agy ${agyBinary === null ? "off" : `on [${[...agyRoutes].map(([agent, model]) => `${agent}=${model}`).join(", ")}]`}, memory ${memory === undefined ? "off" : `${memory.identity} (+${memory.skills} memory skills, curation [${memory.curation.join(", ")}])`}`,
    )
    return async () => {
      await Promise.all(stops.map((stop) => stop()))
    }
  },
})
