import { expect, test } from "bun:test"
import { join } from "node:path"
import { createLspDiagnostics } from "../../src/hooks/lsp-diagnostics.ts"

const directory = join(import.meta.dir, "../..")
const existingFile = join(directory, "src/hooks/lsp-diagnostics.ts")
const absentFile = join(directory, "tests/e2e/__lsp_feedback_new_file__.ts")

function mutation(path = existingFile) {
  return { sessionID: "session", messageID: "message", id: "call", tool: "write", input: { path } }
}

function diagnostics(...codes: number[]) {
  return {
    content: [{ type: "text", text: codes.join("\n") }],
    details: {
      mode: "file",
      diagnostics: codes.map((code) => ({ diagnostic: { severity: 1, source: "ts", code, message: String(code) } })),
    },
  }
}

function kinds(text: string) {
  return [...text.matchAll(/\[lsp:([\w-]+)\]/g)].map((match) => match[1])
}

test("missing-server guidance is not a code error and keeps the session cache", async () => {
  const hooks = createLspDiagnostics(directory, async () => ({
    callToolViaDaemon: async () => ({
      content: [{ type: "text", text: "fixture setup guidance" }],
      details: { availability: { kind: "not_installed", serverId: "fixture", installDecisionTool: false } },
    }),
  }))
  const event = mutation()

  const first = await hooks.after(event, {})
  const repeated = await hooks.after(event, {})
  hooks.compaction(event.sessionID)
  const afterCompaction = await hooks.after(event, {})

  expect([kinds(first), kinds(repeated), kinds(afterCompaction)]).toEqual([["setup-guidance"], [], ["setup-guidance"]])
})

test.each(["load", "throw", "isError", "errorKind"])("daemon failure (%s) is not a code error", async (mode) => {
  const failure = new Error("fixture failure")
  const hooks = createLspDiagnostics(directory, async () => {
    if (mode === "load") throw failure
    return {
      callToolViaDaemon: async () => {
        if (mode === "throw") throw failure
        return {
          content: [{ type: "text", text: failure.message }],
          ...(mode === "isError" ? { isError: true } : { details: { errorKind: "missing_dependency" } }),
        }
      },
    }
  })

  const feedback = await hooks.after(mutation(), {})

  expect(kinds(feedback)).toEqual(["check-failed"])
  expect(feedback).toContain(failure.message)
})

test.each(["write", "patch"])("errors are new when %s creates a path absent before the tool call", async (tool) => {
  let checks = 0
  const hooks = createLspDiagnostics(directory, async () => ({
    callToolViaDaemon: async () => {
      checks++
      return diagnostics(2322)
    },
  }))
  const event = {
    ...mutation(absentFile),
    tool,
    input: tool === "write" ? { path: absentFile } : { patchText: `*** Begin Patch\n*** Add File: ${absentFile}\n+x\n*** End Patch` },
  }
  hooks.before(event)

  const feedback = await hooks.after(event, {})

  expect(kinds(feedback)).toEqual(["new-file-errors"])
  expect(feedback).toContain(`LSP errors detected in ${absentFile}`)
  expect(checks).toBe(1)
})

test("an existing-file error without a prior observation is not attributed to the edit", async () => {
  const hooks = createLspDiagnostics(directory, async () => ({ callToolViaDaemon: async () => diagnostics(2322) }))
  const event = mutation()
  hooks.before(event)

  const feedback = await hooks.after(event, {})

  expect(kinds(feedback)).toEqual(["baseline-unverified"])
})

test("previous observations only account for the errors seen before this tool call", async () => {
  let current = diagnostics(2322)
  const hooks = createLspDiagnostics(directory, async () => ({ callToolViaDaemon: async () => current }))
  const event = mutation()
  await hooks.after(event, {})
  const later = { ...event, id: "later" }
  hooks.before(later)
  current = diagnostics(2322, 2322)

  const mixed = await hooks.after(later, {})

  expect(kinds(mixed)).toEqual(["baseline-unverified"])
  const next = { ...event, id: "next" }
  hooks.before(next)
  expect(kinds(await hooks.after(next, {}))).toEqual(["previously-observed"])
})

test("a patch move to an absent destination does not prove new errors", async () => {
  const hooks = createLspDiagnostics(directory, async () => ({ callToolViaDaemon: async () => diagnostics(2322) }))
  const event = {
    ...mutation(),
    tool: "patch",
    input: { patchText: `*** Begin Patch\n*** Update File: ${existingFile}\n*** Move to: ${absentFile}\n@@\n-x\n+y\n*** End Patch` },
  }
  hooks.before(event)

  const feedback = await hooks.after(event, {})

  expect(kinds(feedback)).toEqual(["baseline-unverified"])
})
