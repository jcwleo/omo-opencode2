import { expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { Plugin } from "@opencode/plugin"
import { AgyRunner } from "../../src/agy/run.ts"
import { registerAgySubagents } from "../../src/agy/subagent.ts"

const agent = "omo/quick"
const model = "gemini-4-neon-low"
const parentID = "ses_parent"
const childID = "ses_child"
const command = [process.execPath, new URL("./fake-agy/server.ts", import.meta.url).pathname]

type Context = Plugin.Context
type ToolEditor = Parameters<Parameters<Context["tool"]["transform"]>[0]>[0]
type Execute = Exclude<ReturnType<ToolEditor["get"]>, undefined>["execute"]
type Metadata = NonNullable<Parameters<Context["session"]["update"]>[0]["metadata"]>
type Faults = {
  readonly failLink?: boolean
  readonly beforeUpdate?: (metadata: Metadata) => Promise<void>
  readonly afterUpdate?: (metadata: Metadata) => void
  readonly deliver?: (notice: Parameters<Context["session"]["synthetic"]>[0]) => Promise<unknown>
}

async function withChild(faults: Faults, use: (fixture: {
  readonly call: (prompt: string, sessionID?: string) => ReturnType<Execute>
  readonly metadata: () => Metadata
  readonly permissions: string[][]
  readonly nativeCalls: () => number
}) => Promise<void>): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), "omo-agy-rounds-"))
  let metadata: Metadata = {}
  let link: unknown
  let nativeCalls = 0
  const permissions: string[][] = []
  const native: Execute = async () => {
    nativeCalls++
    return { content: "native" }
  }
  const tool = { name: "subagent", description: "", input: { type: "object" }, execute: native } satisfies Parameters<Parameters<ToolEditor["update"]>[1]>[0]
  const editor = {
    update: (name: string, wrap: Parameters<ToolEditor["update"]>[1]) => {
      if (name === "subagent") wrap(tool)
    },
  }
  const ctx = {
    location: { directory },
    agent: { get: async () => ({ data: { system: "" } }) },
    storage: {
      get: async () => link,
      set: async (_key: string, value: unknown) => {
        if (faults.failLink) throw new Error("link write failed")
        link = value
      },
    },
    permission: {
      assert: async (input: Parameters<Context["permission"]["assert"]>[0]) => { permissions.push([...input.resources]) },
    },
    session: {
      create: async (input: Parameters<Context["session"]["create"]>[0]) => {
        metadata = input?.metadata ?? {}
        return { id: childID }
      },
      get: async () => ({ id: childID, parentID, agent, metadata: structuredClone(metadata) }),
      update: async (input: Parameters<Context["session"]["update"]>[0]) => {
        const next = input.metadata ?? {}
        await faults.beforeUpdate?.(next)
        metadata = structuredClone(next)
        faults.afterUpdate?.(metadata)
      },
      synthetic: faults.deliver,
    },
    tool: { transform: async (fn: (editor: Pick<ToolEditor, "update">) => void) => fn(editor) },
  } as unknown as Context
  const runner = new AgyRunner(ctx, command)
  try {
    await registerAgySubagents(ctx, runner, new Map([[agent, model]]))
    const context = { sessionID: parentID, agent: "sisyphus", messageID: "msg_parent", id: "call_parent" } as Parameters<Execute>[1]
    await use({
      call: (prompt, sessionID) => tool.execute({ agent: sessionID === undefined ? agent : "omo/writing", prompt, description: prompt, sessionID }, context),
      metadata: () => metadata,
      permissions,
      nativeCalls: () => nativeCalls,
    })
  } finally {
    runner.stop()
    await rm(directory, { recursive: true, force: true })
  }
}

test("a follow-up resumes from child metadata when storing the ACP link failed", async () => {
  const first = Promise.withResolvers<void>()
  const second = Promise.withResolvers<void>()
  await withChild({
    failLink: true,
    deliver: async (notice) => (notice.description === "first" ? first : second).resolve(),
  }, async ({ call, metadata, permissions, nativeCalls }) => {
    await call("first")
    await first.promise
    const acpID = metadata().agySessionID

    expect((await call("second", childID)).output).toMatchObject({ sessionID: childID, status: "running" })
    await second.promise

    expect(nativeCalls()).toBe(0)
    expect(permissions).toEqual([[agent], [agent]])
    expect(metadata()).toMatchObject({ agySessionID: acpID, state: "completed", rounds: [{ task: "first" }, { task: "second" }] })
  })
})

test("an agy-marked child fails clearly when neither link nor ACP session metadata was saved", async () => {
  const reported = Promise.withResolvers<void>()
  await withChild({
    failLink: true,
    beforeUpdate: async () => { throw new Error("metadata write failed") },
    deliver: async () => reported.resolve(),
  }, async ({ call, nativeCalls }) => {
    await call("first")
    await reported.promise

    const [resume] = await Promise.allSettled([call("second", childID)])
    expect(resume).toMatchObject({ status: "rejected", reason: expect.objectContaining({ message: expect.stringContaining("no recoverable follow-up link") }) })

    expect(nativeCalls()).toBe(0)
  })
})

test("a late report failure updates its own round without reverting a newer round", async () => {
  const first = Promise.withResolvers<void>()
  const lateFailure = Promise.withResolvers<void>()
  const second = Promise.withResolvers<void>()
  const recorded = Promise.withResolvers<void>()
  await withChild({
    deliver: async (notice) => {
      if (notice.description === "first") {
        first.resolve()
        await lateFailure.promise
        throw new Error("first delivery failed")
      }
      second.resolve()
    },
    afterUpdate: (metadata) => {
      if (JSON.stringify(metadata).includes("first delivery failed")) recorded.resolve()
    },
  }, async ({ call, metadata }) => {
    await call("first")
    await first.promise
    await call("FAIL second", childID)
    await second.promise

    lateFailure.resolve()
    await recorded.promise
    expect(metadata()).toMatchObject({
      state: "failed",
      rounds: [
        { task: "first", state: "completed", deliveryError: "first delivery failed" },
        { task: "FAIL second", state: "failed" },
      ],
    })
    expect(JSON.stringify(metadata()).match(/first delivery failed/g)).toHaveLength(1)
  })
})

test("a concurrent resume remains busy until the previous round's terminal metadata is committed", async () => {
  const finishing = Promise.withResolvers<void>()
  const release = Promise.withResolvers<void>()
  const reported = Promise.withResolvers<void>()
  const resumed = Promise.withResolvers<void>()
  await withChild({
    beforeUpdate: async (metadata) => {
      if (metadata.state !== "completed") return
      finishing.resolve()
      await release.promise
    },
    deliver: async (notice) => (notice.description === "first" ? reported : resumed).resolve(),
  }, async ({ call, metadata }) => {
    await call("first")
    await finishing.promise

    try {
      const [early] = await Promise.allSettled([call("too early", childID)])
      expect(early).toMatchObject({ status: "rejected", reason: expect.objectContaining({ message: expect.stringContaining("still running") }) })
    } finally {
      release.resolve()
    }
    await reported.promise

    expect(metadata()).toMatchObject({ state: "completed", rounds: [{ task: "first" }] })

    const contenders = ["resume A", "resume B"]
    const results = await Promise.allSettled(contenders.map((prompt) => call(prompt, childID)))
    const winningTasks = contenders.filter((_prompt, index) => results[index]?.status === "fulfilled")
    expect(winningTasks).toHaveLength(1)
    expect(results).toContainEqual({ status: "rejected", reason: expect.objectContaining({ message: expect.stringContaining("still running") }) })
    await resumed.promise
    expect(metadata()).toMatchObject({ state: "completed", rounds: [{ task: "first" }, { task: winningTasks[0] }] })
  })
})
