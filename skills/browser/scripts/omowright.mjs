import { existsSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { guardOmowright } from "./browser-engine-guard.mjs"

export { BROWSER_ENGINE_ENV, BuiltinBrowserUnavailableError, guardOmowright } from "./browser-engine-guard.mjs"

const scriptDir = dirname(fileURLToPath(import.meta.url))
const skillRoot = dirname(scriptDir)

export function resolveOmowrightEntry(env = process.env) {
  const candidates = [
    env.OMOWRIGHT_ROOT ? join(env.OMOWRIGHT_ROOT, "index.js") : undefined,
    join(skillRoot, "runtime", "omowright", "index.js"),
    join(skillRoot, "..", "..", "..", "..", "node_modules", "omowright", "src", "index.js"),
  ].filter((candidate) => candidate !== undefined)
  return candidates.find((candidate) => existsSync(candidate))
}

export function installedBrowser(omowright) {
  return omowright.detectBrowsers().find(({ binary }) => binary && existsSync(binary))?.binary
}

function kernelHost() {
  const { tool, tool_schema: toolSchema } = globalThis
  if (typeof toolSchema !== "function" || tool === undefined || tool === null) return undefined
  return {
    async listTools() {
      const listed = await toolSchema()
      return Array.isArray(listed?.tools) ? listed.tools : []
    },
    async callTool(name, args) {
      return await tool[name](args)
    },
  }
}

export async function loadOmowright(env = process.env, host = kernelHost()) {
  const entry = resolveOmowrightEntry(env)
  if (entry === undefined) {
    throw new Error(
      "omowright is missing: expected skills/browser/runtime/omowright/index.js or a bundled index.js under OMOWRIGHT_ROOT",
    )
  }
  const raw = await import(pathToFileURL(entry).href)
  const omowright = guardOmowright(raw, { env, host })
  return {
    entry,
    omowright: {
      ...omowright,
      async connectPipe({ browserPath, ...options } = {}) {
        const mac = process.platform === "darwin"
        const { browserArgs = [], spawnOptions } = options
        if (!browserPath || mac) {
          const profiles = browserArgs.filter((arg) => /^--user-data-dir(?:=|$)/.test(arg))
          if (profiles.length !== 1 || !/^--user-data-dir=\S/.test(profiles[0]) || browserArgs.includes("--")) {
            throw new Error("Pass one task-owned --user-data-dir=<path> without a '--' argument separator.")
          }
        }
        browserPath ??= installedBrowser(omowright)
        if (!browserPath) throw new Error("No installed Chromium-family browser found. Supply an existing browserPath.")
        if (mac) {
          // A sandbox HOME can trigger a login Keychain creation prompt even in headless Chrome.
          const env = { ...(spawnOptions?.env ?? process.env) }
          delete env.HOME
          options.spawnOptions = { ...spawnOptions, env }
          options.browserArgs = [...browserArgs.filter((arg) => !/^--use-mock-keychain(?:=|$)/.test(arg)), "--use-mock-keychain"]
        }
        return omowright.connectPipe({ ...options, browserPath })
      },
    },
  }
}
