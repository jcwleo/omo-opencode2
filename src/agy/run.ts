import type { Plugin } from "@opencode/plugin"
import { isRecord } from "../omo/shared.ts"
import { AcpConnection, type PermissionOutcome } from "./acp.ts"
import { chooseOption, permissionCheckFor, permissionResources, TurnLog, type TurnOutcome } from "./turn.ts"

export type PermissionRules = { readonly sessionID: string; readonly agent: string }

export type AgyRunRequest = {
  readonly prompt: string
  readonly model: string | undefined
  readonly resume: string | undefined
  readonly systemPrompt: string | undefined
  /** The agent whose permission rules judge Antigravity's requests, and the session that asks for approval. */
  readonly rules: PermissionRules
}

export type AgyRunResult = { readonly outcome: TurnOutcome; readonly log: TurnLog }

/** `done` never rejects: a failed turn resolves with a `failed` outcome. */
export type AgyRun = { readonly sessionID: string; readonly done: Promise<AgyRunResult> }

export class AgyError extends Error {
  override readonly name = "AgyError"
}

export class AgyBusyError extends AgyError {}

const CLIENT_CAPABILITIES = { fs: { readTextFile: false, writeTextFile: false }, terminal: false }

export const errorText = (error: unknown): string => (error instanceof Error ? error.message : String(error))

export class AgyRunner {
  private readonly connections = new Set<AcpConnection>()
  private readonly running = new Set<string>()

  constructor(
    private readonly ctx: Plugin.Context,
    private readonly command: readonly string[],
  ) {}

  async start(request: AgyRunRequest): Promise<AgyRun> {
    if (request.resume !== undefined && this.running.has(request.resume)) {
      throw new AgyBusyError(`agy session ${request.resume} is still running; continue it after its report arrives`)
    }
    const cwd = this.ctx.location.directory
    const log = new TurnLog(cwd)
    const connection = new AcpConnection(this.command, cwd, {
      update: (update) => log.record(update),
      permission: (params) => this.decide(params, request.rules, log),
    })
    this.connections.add(connection)
    if (request.resume !== undefined) this.running.add(request.resume)
    const release = (): void => {
      connection.close()
      this.connections.delete(connection)
    }
    const sessionID = await this.open(connection, request).catch((error: unknown) => {
      release()
      if (request.resume !== undefined) this.running.delete(request.resume)
      throw error
    })
    this.running.add(sessionID)
    const done = connection
      .request("session/prompt", { sessionId: sessionID, prompt: [{ type: "text", text: request.prompt }] })
      .then(
        (result): TurnOutcome => ({ kind: "finished", stopReason: isRecord(result) && typeof result.stopReason === "string" ? result.stopReason : "unknown" }),
        (error: unknown): TurnOutcome => ({ kind: "failed", error: errorText(error) }),
      )
      .then((outcome) => {
        release()
        this.running.delete(sessionID)
        return { outcome, log }
      })
    return { sessionID, done }
  }

  stop(): void {
    for (const connection of this.connections) connection.close()
  }

  private async decide(params: Record<string, unknown>, rules: PermissionRules, log: TurnLog): Promise<PermissionOutcome> {
    const check = permissionCheckFor(isRecord(params.toolCall) ? params.toolCall : {})
    try {
      let resources = [...check.resources]
      if (check.paths?.length) {
        const [agent, session] = await Promise.all([this.ctx.agent.get({ agentID: rules.agent }), this.ctx.session.get({ sessionID: rules.sessionID })])
        resources = await permissionResources(check, this.ctx.location.directory, [...agent.data.permissions, ...(session.permissions ?? [])])
      }
      await this.ctx.permission.assert({ sessionID: rules.sessionID, agent: rules.agent, action: check.action, resources, metadata: { title: check.title, via: "agy" } })
      return chooseOption(params.options, true)
    } catch (error) {
      // Any failure to obtain approval is a refusal; the reason goes into the report.
      log.deny(check, errorText(error))
      return chooseOption(params.options, false)
    }
  }

  private async open(connection: AcpConnection, request: AgyRunRequest): Promise<string> {
    await connection.request("initialize", { protocolVersion: 1, clientCapabilities: CLIENT_CAPABILITIES })
    const location = { cwd: this.ctx.location.directory, mcpServers: [] }
    let sessionID = request.resume
    if (sessionID === undefined) {
      // agy accepts the standard `systemPrompt` field but ignores it; its advertised `_meta.antigravity.systemPrompt.append`
      // is applied, and a resumed session keeps it.
      const system = request.systemPrompt === undefined ? {} : { _meta: { antigravity: { systemPrompt: { append: request.systemPrompt } } } }
      const created = await connection.request("session/new", { ...location, ...system })
      if (!isRecord(created) || typeof created.sessionId !== "string") throw new AgyError("agy acp answered session/new without a sessionId")
      sessionID = created.sessionId
    } else {
      await connection.request("session/resume", { ...location, sessionId: sessionID })
    }
    if (request.model !== undefined) await connection.request("session/set_config_option", { sessionId: sessionID, configId: "model", value: request.model })
    return sessionID
  }
}
