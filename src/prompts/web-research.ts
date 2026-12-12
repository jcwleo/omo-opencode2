import type { Plugin } from "@opencode/plugin"

export const WEB_RESEARCH_INSTRUCTIONS = `## Web search and page retrieval

Respect user choices and permissions. Prefer specialized tools for docs and code. For general search and extraction prefer available Exa web_search_exa and web_fetch_exa (in Code Mode discover with search({ namespace: "exa" })). If unavailable or failing, use permitted websearch or webfetch without retrying or changing setup. Use webfetch for raw HTML or incomplete extraction.`

export async function registerWebResearch(ctx: Plugin.Context): Promise<void> {
  await ctx.session.hook("context", (event) => {
    const tools = event.tools
    const exaCatalog = tools.execute && event.system.some((part) => part.type === "text" && /^- exa \(\d+ tools?\b/m.test(part.text))
    if (!tools.websearch && !tools.webfetch && !tools.exa_web_search_exa && !tools.exa_web_fetch_exa && !exaCatalog) return
    event.system.push({ type: "text", text: WEB_RESEARCH_INSTRUCTIONS })
  })
}
