import { existsSync, lstatSync, realpathSync } from "node:fs"
import { homedir } from "node:os"
import { join, resolve } from "node:path"
import { pathToFileURL } from "node:url"
import type { Plugin } from "@opencode/plugin"
import {
  classifyPostEditFileLocation,
  collectPostEditDiagnostics,
  createPostEditNotConfiguredCache,
  postEditOutcomeFromDaemonResult,
  resetPostEditNotConfiguredCache,
  type PostEditNotConfiguredCache,
} from "../omo/core.generated.js"
import { appendToolText, isRecord, RUNTIME_ROOT } from "../omo/shared.ts"
import { absolutePath, MUTATION_TOOLS, mutatedFilePaths } from "./mutated-files.ts"

type DaemonResult = { readonly content: readonly { readonly type: string; readonly text?: string }[]; readonly details?: unknown; readonly isError?: boolean }
type DaemonClient = { callToolViaDaemon(name: string, args: Record<string, unknown>, options: { context: Record<string, unknown> }): Promise<DaemonResult> }
type Mutation = { readonly sessionID: string; readonly messageID: string; readonly id: string; readonly tool: string; readonly input: unknown }
type Baseline = "absent" | readonly string[]

// The daemon resolves language servers from omo's LSP config files, the same paths omo-senpi passes.
const CONFIG_DIRS = [".omo", ".pi"] as const

function firstExistingOrBranded(root: string, file: string): string {
  const candidates = CONFIG_DIRS.map((dir) => join(root, dir, file))
  return candidates.find((path) => existsSync(path)) ?? join(root, CONFIG_DIRS[0], file)
}

function requestContext(directory: string): Record<string, unknown> {
  const cwd = existsSync(directory) ? realpathSync(directory) : resolve(directory)
  const home = resolve(process.env.HOME?.trim() || homedir())
  return {
    cwd,
    projectConfigPaths: CONFIG_DIRS.map((dir) => join(cwd, dir, "lsp-client.json")),
    userConfigPath: firstExistingOrBranded(home, "lsp-client.json"),
    installDecisionsPath: firstExistingOrBranded(home, "lsp-install-decisions.json"),
    capabilities: { installDecisionTool: false },
  }
}

function loadDaemonClient(): Promise<DaemonClient> {
  return import(pathToFileURL(join(RUNTIME_ROOT, "lsp-daemon/dist/client.js")).href).then((module: unknown) => {
    if (!isRecord(module) || typeof module.callToolViaDaemon !== "function") throw new Error("staged lsp-daemon has no callToolViaDaemon export; run `bun run sync:runtime`")
    return module as DaemonClient
  })
}

function creationTargets(event: Mutation, directory: string): readonly string[] {
  if (event.tool === "write") return mutatedFilePaths(event.tool, event.input, undefined, directory)
  if (event.tool !== "patch" || !isRecord(event.input)) return []
  const input = event.input
  const patch = [input.patchText, input.input, input.patch, input.command].find((value) => typeof value === "string")
  if (typeof patch !== "string") return []
  const targets = new Set<string>()
  const moves = new Set<string>()
  for (const line of patch.split(/\r?\n/)) {
    const header = /^\*\*\* (Add File|Move to): (.+)$/.exec(line)
    const path = header?.[2]?.trim()
    if (path) (header?.[1] === "Add File" ? targets : moves).add(absolutePath(directory, path))
  }
  return [...targets].filter((path) => !moves.has(path))
}

function wasAbsent(filePath: string): boolean {
  try {
    return lstatSync(filePath, { throwIfNoEntry: false }) === undefined
  } catch (error) {
    if (error instanceof Error) return false
    throw error
  }
}

function diagnosticFingerprints(response: DaemonResult): readonly string[] | undefined {
  const details = response.details
  if (response.isError || !isRecord(details) || details.mode !== "file" || details.errorKind !== undefined || details.error !== undefined || !Array.isArray(details.diagnostics)) return
  const fingerprints: string[] = []
  for (const entry of details.diagnostics) {
    if (!isRecord(entry) || !isRecord(entry.diagnostic)) return
    const { severity, source, code, message } = entry.diagnostic
    if (severity !== 1 || typeof message !== "string") return
    // Edits can shift line numbers without changing the diagnostic.
    fingerprints.push(JSON.stringify([source, code, message]))
  }
  return fingerprints
}

function previouslyObserved(diagnostics: readonly string[], baseline: readonly string[]): number {
  const counts = new Map<string, number>()
  for (const error of baseline) counts.set(error, (counts.get(error) ?? 0) + 1)
  let matches = 0
  for (const error of diagnostics) {
    const remaining = counts.get(error) ?? 0
    if (remaining === 0) continue
    counts.set(error, remaining - 1)
    matches++
  }
  return matches
}

function callKey(event: Mutation): string {
  return JSON.stringify([event.sessionID, event.messageID, event.id, event.tool])
}

export function createLspDiagnostics(directory: string, loadClient = loadDaemonClient) {
  const caches = new Map<string, PostEditNotConfiguredCache>()
  const observed = new Map<string, Map<string, readonly string[]>>()
  const pending = new Map<string, Map<string, Baseline>>()
  let client: Promise<DaemonClient> | undefined

  function compaction(sessionID: string): void {
    const cache = caches.get(sessionID)
    if (cache !== undefined) resetPostEditNotConfiguredCache(cache)
    observed.delete(sessionID)
  }

  function before(event: Mutation): void {
    if (!MUTATION_TOOLS.has(event.tool)) return
    const baselines = new Map<string, Baseline>()
    const earlier = observed.get(event.sessionID)
    for (const path of mutatedFilePaths(event.tool, event.input, undefined, directory)) {
      const diagnostics = earlier?.get(path)
      if (diagnostics !== undefined) baselines.set(path, diagnostics)
    }
    // A read-only daemon baseline for existing files is not available; don't run LSP twice per edit.
    for (const path of creationTargets(event, directory)) {
      if (wasAbsent(path)) baselines.set(path, "absent")
    }
    if (baselines.size > 0) pending.set(callKey(event), baselines)
  }

  async function after(event: Mutation, result?: { readonly metadata?: unknown }): Promise<string> {
    if (!MUTATION_TOOLS.has(event.tool)) return ""
    const key = callKey(event)
    const baselines = pending.get(key)
    pending.delete(key)
    if (result === undefined) return ""
    const filePaths = mutatedFilePaths(event.tool, event.input, result.metadata, directory)
    if (filePaths.length === 0) return ""
    const creations = new Set(creationTargets(event, directory))
    const cache = caches.get(event.sessionID) ?? createPostEditNotConfiguredCache()
    caches.set(event.sessionID, cache)
    const earlier = observed.get(event.sessionID) ?? new Map<string, readonly string[]>()
    observed.set(event.sessionID, earlier)
    const current = new Map<string, readonly string[]>()
    const feedback = await collectPostEditDiagnostics({
      filePaths,
      cache,
      maxConcurrency: 4,
      locateFile: (filePath) => classifyPostEditFileLocation(filePath, { cwd: directory, agentDirs: [] }),
      runDiagnostics: async (filePath) => {
        earlier.delete(filePath)
        client ??= loadClient()
        const daemon = await client
        const response = await daemon.callToolViaDaemon("diagnostics", { filePath, severity: "error" }, { context: requestContext(directory) })
        const outcome = postEditOutcomeFromDaemonResult(response)
        if (typeof outcome !== "string") return outcome
        const diagnostics = diagnosticFingerprints(response)
        if (diagnostics === undefined) return outcome.trim() && outcome.trim() !== "No diagnostics found"
          ? outcome
          : "No usable result from the diagnostics check."
        if (diagnostics.length > 0) {
          current.set(filePath, diagnostics)
          earlier.set(filePath, diagnostics)
        }
        return outcome
      },
    })
    return feedback.blocks.map(({ filePath, diagnostics, blocking }) => {
      if (!blocking) return `[lsp:setup-guidance] LSP setup guidance for ${filePath}:\n${diagnostics}`
      const errors = current.get(filePath)
      if (errors === undefined) return `[lsp:check-failed] LSP check could not complete for ${filePath}:\n${diagnostics}`
      const baseline = baselines?.get(filePath)
      const heading = `LSP errors detected in ${filePath}`
      if (baseline === "absent" && creations.has(filePath)) return `[lsp:new-file-errors] ${heading} (new file):\n${diagnostics}`
      const matches = baseline === undefined || baseline === "absent" ? 0 : previouslyObserved(errors, baseline)
      if (matches === errors.length) return `[lsp:previously-observed] ${heading} (matched an earlier check; not attributed to this edit):\n${diagnostics}`
      const known = matches > 0 ? `; ${matches} of ${errors.length} match an earlier check` : ""
      return `[lsp:baseline-unverified] ${heading} (unverified whether introduced by this edit${known}):\n${diagnostics}`
    }).join("\n\n")
  }

  return { before, after, compaction }
}

export async function registerLspDiagnostics(ctx: Plugin.Context): Promise<void> {
  const diagnostics = createLspDiagnostics(ctx.location.directory)
  await ctx.session.hook("compaction", (event) => diagnostics.compaction(event.sessionID))
  await ctx.tool.hook("execute.before", diagnostics.before)
  await ctx.tool.hook("execute.after", async (event) => {
    if (event.status !== "completed") {
      await diagnostics.after(event)
      return
    }
    const text = await diagnostics.after(event, event.result)
    if (text.length > 0) event.result = { ...event.result, content: appendToolText(event.result.content, text) }
  })
}
