import type { Plugin } from "@opencode/plugin"
import { hasPresetFor, presetPromptFor } from "./presets.ts"

export async function registerMainPrompt(ctx: Plugin.Context, options: { readonly editDiagnostics: boolean }): Promise<void> {
  await ctx.session.hook("context", async (event) => {
    const base = event.system[0]
    if (base === undefined || base.type !== "text") return
    if (!hasPresetFor(event.model.providerID, event.model.id)) return
    const agent = (await ctx.agent.get({ agentID: event.agent })).data
    if ((agent.system ?? "").trim() !== "") return
    const prompt = presetPromptFor(event.model.providerID, event.model.id, event.tools, {
      delegated: agent.mode === "subagent",
      editDiagnostics: options.editDiagnostics,
    })
    if (prompt === undefined) return
    event.system[0] = { ...base, text: prompt }
  })
}
