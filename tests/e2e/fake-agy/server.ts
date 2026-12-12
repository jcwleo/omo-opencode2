import { appendFileSync, existsSync, readFileSync, watch, writeFileSync } from "node:fs"
import { basename, dirname, join, resolve } from "node:path"

// Stands in for `agy acp`: answers the ACP calls the plugin makes and logs every message it receives. A prompt
// containing `WRITE <file>` asks permission for a write_file edit and performs it only when allowed; `WAIT <path>`
// holds the turn until that absolute path exists; `FAIL` ends the turn with an error.

type Message = { readonly id?: number | string; readonly method?: string; readonly params?: Record<string, unknown>; readonly result?: unknown }

const LOG = process.env.FAKE_AGY_LOG
if (LOG !== undefined) appendFileSync(LOG, `${JSON.stringify({ argv: process.argv.slice(2) })}\n`)
const sessions = new Map<string, string>()
const waiting = new Map<string, (result: unknown) => void>()
let nextRequest = 1

const send = (message: Record<string, unknown>): void => {
  process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`)
}
const update = (sessionId: string, body: Record<string, unknown>) => send({ method: "session/update", params: { sessionId, update: body } })

function askPermission(sessionId: string, toolCall: Record<string, unknown>): Promise<unknown> {
  const id = `perm-${nextRequest++}`
  const answer = new Promise<unknown>((resolve) => waiting.set(id, resolve))
  send({ id, method: "session/request_permission", params: { sessionId, toolCall, options: [{ optionId: "allow", name: "Allow", kind: "allow_once" }, { optionId: "deny", name: "Deny", kind: "reject_once" }] } })
  return answer
}

function appears(path: string): Promise<void> {
  return new Promise((resolve) => {
    const watcher = watch(dirname(path), (_event, name) => {
      if (name !== basename(path) || !existsSync(path)) return
      watcher.close()
      resolve()
    })
    if (existsSync(path)) {
      watcher.close()
      resolve()
    }
  })
}

async function prompt(sessionId: string, text: string): Promise<string> {
  const signal = /WAIT (\S+)/.exec(text)?.[1]
  if (signal !== undefined) await appears(signal)
  const [, operation, target] = /\b(WRITE|READ) (\S+)/.exec(text) ?? []
  if (target === undefined) return `fake agy ${sessionId} received: ${text}`
  const path = resolve(sessions.get(sessionId) ?? process.cwd(), target)
  const writing = operation === "WRITE"
  const toolCall = { toolCallId: `call-${target}`, name: writing ? "write_file" : "read_file", kind: writing ? "edit" : "read", title: `File ${target}`, status: "pending", locations: [{ path }], rawInput: { Path: path } }
  update(sessionId, { sessionUpdate: "tool_call", ...toolCall })
  const answer = await askPermission(sessionId, toolCall)
  const allowed = typeof answer === "object" && answer !== null && JSON.stringify(answer).includes('"optionId":"allow"')
  update(sessionId, { sessionUpdate: "tool_call_update", toolCallId: toolCall.toolCallId, status: allowed ? "completed" : "failed" })
  if (!allowed) return `${writing ? "write to" : "read of"} ${target} was denied`
  if (!writing) return `read ${target}: ${readFileSync(path, "utf8")}`
  writeFileSync(path, "written by fake agy\n")
  return `wrote ${target}`
}

async function handle(message: Message): Promise<void> {
  if (LOG !== undefined) appendFileSync(LOG, `${JSON.stringify(message)}\n`)
  if (message.method === undefined) {
    if (typeof message.id === "string") waiting.get(message.id)?.(message.result)
    return
  }
  const params = message.params ?? {}
  const sessionId = String(params.sessionId)
  switch (message.method) {
    case "initialize":
      return send({ id: message.id, result: { protocolVersion: 1, agentCapabilities: { loadSession: true, sessionCapabilities: { resume: {} } } } })
    case "session/new": {
      const id = `fake-${crypto.randomUUID()}`
      sessions.set(id, String(params.cwd))
      return send({ id: message.id, result: { sessionId: id } })
    }
    case "session/resume":
      if (!sessionId.startsWith("fake-") || existsSync(join(String(params.cwd), `.expired-${sessionId}`))) return send({ id: message.id, error: { code: -32603, message: `Failed to read session ${sessionId}` } })
      sessions.set(sessionId, String(params.cwd))
      return send({ id: message.id, result: {} })
    case "session/set_config_option":
      if (!String(params.value).startsWith("gemini-")) return send({ id: message.id, error: { code: -32602, message: `Unknown model ID: ${String(params.value)}` } })
      return send({ id: message.id, result: { configOptions: [] } })
    case "session/prompt": {
      const blocks = Array.isArray(params.prompt) ? params.prompt : []
      const text = blocks.map((block: { text?: string }) => block.text ?? "").join("")
      if (text.includes("FAIL")) return send({ id: message.id, error: { code: -32603, message: "fake agy failed the turn" } })
      update(sessionId, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: await prompt(sessionId, text) } })
      return send({ id: message.id, result: { stopReason: /^STOP (\w+)$/.exec(text)?.[1] ?? "end_turn" } })
    }
    default:
      return send({ id: message.id, error: { code: -32601, message: `method not found: ${message.method}` } })
  }
}

let buffer = ""
for await (const chunk of process.stdin) {
  buffer += chunk.toString()
  let newline = buffer.indexOf("\n")
  while (newline >= 0) {
    const line = buffer.slice(0, newline).trim()
    buffer = buffer.slice(newline + 1)
    if (line !== "") void handle(JSON.parse(line) as Message)
    newline = buffer.indexOf("\n")
  }
}
