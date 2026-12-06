import { mkdir } from "node:fs/promises"
import { homedir } from "node:os"
import { join } from "node:path"
import type { Plugin } from "@opencode/plugin"
import { isRecord, omoLogger } from "../omo/shared.ts"
import { AgyError, AgyRunner, errorText } from "./run.ts"
import { registerAgySubagents } from "./subagent.ts"

export const AGY_TOOL_NAME = "agy"
export const AGY_REPORT_SOURCE = "omo-agy"

const AGY_TOOL_DESCRIPTION = [
  "Delegate a task to Google's Antigravity agent (Gemini) through the local `agy` CLI over the Agent Client Protocol.",
  "It runs as its own agent in a separate Antigravity session with fresh context in this directory and uses its own tools.",
  "Each file edit, command, or fetch it asks permission for is checked against your permission rules; denied ones are listed in its report.",
  "Use it when the user asks for Gemini or Antigravity, or for an independent second opinion.",
  "It always runs in the background: the call returns a sessionID at once and the report arrives later as an <agy> message, so keep working or end your turn instead of waiting.",
  "Pass that sessionID to continue the same conversation after its report has arrived.",
].join(" ")

const AGY_TOOL_INPUT = {
  type: "object",
  properties: {
    description: { type: "string", description: "A short 3-5 word label for the task, repeated in the report." },
    prompt: {
      type: "string",
      description: "The complete task. The agent sees none of this conversation, so name every file, constraint, and expected output it needs.",
    },
    model: {
      type: "string",
      description: "An id from `agy models`, such as gemini-4-neon-high (model and thinking level). Omit for the plugin's agyModel option or Antigravity's default.",
    },
    sessionID: { type: "string", description: "Continue the agy conversation whose report named this sessionID." },
  },
  required: ["description", "prompt"],
  additionalProperties: false,
} as const

type AgyRequest = { readonly description: string; readonly prompt: string; readonly model: string | undefined; readonly sessionID: string | undefined }

function field(params: Record<string, unknown>, key: string): string | undefined {
  const value = params[key]
  if (value === undefined) return undefined
  if (typeof value !== "string" || value.trim() === "") throw new AgyError(`${key} must be a non-empty string`)
  return value.trim()
}

function parseRequest(input: unknown): AgyRequest {
  const params = isRecord(input) ? input : {}
  const description = field(params, "description")
  const prompt = field(params, "prompt")
  if (description === undefined || prompt === undefined) throw new AgyError("description and prompt are required")
  return { description, prompt, model: field(params, "model"), sessionID: field(params, "sessionID") }
}

/** Registers the agy tool and runs the agents `routes` maps (agent id → agy model id) through agy. */
export async function registerAgy(ctx: Plugin.Context, binary: string, routes: ReadonlyMap<string, string>): Promise<() => void> {
  // By default agy gets a Gemini directory of its own, so the user's agy plugins, rules, hooks, MCP servers, and
  // settings (such as auto-allowed commands) stay out of runs the plugin starts; the sign-in lives elsewhere and still
  // works. The directory also holds the conversations, so it must stay the same for follow-ups to resume.
  const geminiDir = ctx.options.agyUserCustomizations === true ? undefined : join(process.env.XDG_DATA_HOME?.trim() || join(homedir(), ".local", "share"), "omo-opencode2", "agy")
  if (geminiDir !== undefined) await mkdir(geminiDir, { recursive: true })
  const runner = new AgyRunner(ctx, [binary, "acp", ...(geminiDir === undefined ? [] : ["--gemini-dir", geminiDir])])
  const defaultModel = typeof ctx.options.agyModel === "string" ? ctx.options.agyModel : undefined

  await ctx.tool.transform((editor) => {
    editor.add({
      name: AGY_TOOL_NAME,
      description: AGY_TOOL_DESCRIPTION,
      input: AGY_TOOL_INPUT,
      options: { codemode: false },
      execute: async (input, context) => {
        const request = parseRequest(input)
        const model = request.model ?? defaultModel
        const run = await runner.start({ prompt: request.prompt, model, resume: request.sessionID, systemPrompt: undefined, rules: { sessionID: context.sessionID, agent: context.agent } })
        void run.done
          .then(({ outcome, log }) =>
            ctx.session.synthetic({
              sessionID: context.sessionID,
              text: log.render({ sessionID: run.sessionID, description: request.description, outcome }),
              description: `agy: ${request.description}`,
              metadata: { source: AGY_REPORT_SOURCE, agySessionID: run.sessionID },
              resume: true,
            }),
          )
          .catch((error: unknown) => omoLogger.warn(`agy report for session ${run.sessionID} was not delivered`, errorText(error)))
        return {
          content: `Started agy session ${run.sessionID}${model === undefined ? "" : ` on ${model}`}. Its report arrives as an <agy> message when it finishes; do not wait or poll for it.`,
          metadata: { sessionID: run.sessionID, ...(model === undefined ? {} : { model }) },
        }
      },
    })
  })
  if (routes.size > 0) await registerAgySubagents(ctx, runner, routes)

  return () => runner.stop()
}
