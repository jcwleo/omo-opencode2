import type { Subprocess } from "bun"
import { isRecord } from "../omo/shared.ts"

type JsonRpcId = number | string

export type PermissionOutcome = { readonly outcome: "selected"; readonly optionId: string } | { readonly outcome: "cancelled" }

export interface AcpHandlers {
  readonly update: (update: Record<string, unknown>) => void
  /** Must resolve: a refusal is an outcome, not an error. */
  readonly permission: (params: Record<string, unknown>) => Promise<PermissionOutcome>
}

export class AcpError extends Error {
  override readonly name = "AcpError"
}

const STDERR_TAIL_CHARS = 4_000

export class AcpConnection {
  private readonly proc: Subprocess<"pipe", "pipe", "pipe">
  private readonly pending = new Map<JsonRpcId, { readonly resolve: (value: unknown) => void; readonly reject: (error: Error) => void }>()
  private nextId = 1
  private stderrTail = ""
  private failure: AcpError | undefined

  constructor(
    command: readonly string[],
    cwd: string,
    private readonly handlers: AcpHandlers,
  ) {
    this.proc = Bun.spawn([...command], { cwd, stdin: "pipe", stdout: "pipe", stderr: "pipe" })
    void this.readStdout().catch((error: unknown) => this.fail(error instanceof Error ? error.message : String(error)))
    void this.readStderr()
    void this.proc.exited.then((code) => this.fail(`agy acp exited with code ${code}`))
  }

  request(method: string, params: Record<string, unknown>): Promise<unknown> {
    if (this.failure !== undefined) return Promise.reject(this.failure)
    const id = this.nextId++
    const result = new Promise<unknown>((resolve, reject) => this.pending.set(id, { resolve, reject }))
    this.send({ jsonrpc: "2.0", id, method, params })
    return result
  }

  close(): void {
    this.proc.kill()
  }

  private send(message: Record<string, unknown>): void {
    if (this.failure !== undefined) return
    this.proc.stdin.write(`${JSON.stringify(message)}\n`)
    void this.proc.stdin.flush()
  }

  private fail(reason: string): void {
    if (this.failure !== undefined) return
    const tail = this.stderrTail.trim()
    this.failure = new AcpError(tail === "" ? reason : `${reason}: ${tail}`)
    for (const entry of this.pending.values()) entry.reject(this.failure)
    this.pending.clear()
    this.proc.kill()
  }

  private async readStdout(): Promise<void> {
    const decoder = new TextDecoder()
    let buffer = ""
    for await (const chunk of this.proc.stdout) {
      buffer += decoder.decode(chunk, { stream: true })
      let newline = buffer.indexOf("\n")
      while (newline >= 0) {
        const line = buffer.slice(0, newline).trim()
        buffer = buffer.slice(newline + 1)
        if (line !== "") this.dispatch(JSON.parse(line))
        newline = buffer.indexOf("\n")
      }
    }
  }

  private async readStderr(): Promise<void> {
    const decoder = new TextDecoder()
    for await (const chunk of this.proc.stderr) this.stderrTail = (this.stderrTail + decoder.decode(chunk, { stream: true })).slice(-STDERR_TAIL_CHARS)
  }

  private dispatch(message: unknown): void {
    if (!isRecord(message)) throw new AcpError("agy acp sent a message that is not a JSON object")
    const id = typeof message.id === "number" || typeof message.id === "string" ? message.id : undefined
    if (typeof message.method === "string") {
      this.incoming(message.method, id, isRecord(message.params) ? message.params : {})
      return
    }
    const entry = id === undefined ? undefined : this.pending.get(id)
    if (id === undefined || entry === undefined) return
    this.pending.delete(id)
    if (isRecord(message.error)) entry.reject(new AcpError(`${String(message.error.message)} (code ${String(message.error.code)})`))
    else entry.resolve(message.result)
  }

  private incoming(method: string, id: JsonRpcId | undefined, params: Record<string, unknown>): void {
    if (id === undefined) {
      if (method === "session/update" && isRecord(params.update)) this.handlers.update(params.update)
      return
    }
    if (method === "session/request_permission") {
      void this.handlers.permission(params).then(
        (outcome) => this.send({ jsonrpc: "2.0", id, result: { outcome } }),
        (error: unknown) => this.fail(`permission handler failed: ${error instanceof Error ? error.message : String(error)}`),
      )
      return
    }
    // The client advertises no fs or terminal capability, so any other agent request is unsupported.
    this.send({ jsonrpc: "2.0", id, error: { code: -32601, message: `method not found: ${method}` } })
  }
}
