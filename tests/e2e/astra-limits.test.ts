import { expect, test } from "bun:test"
import { Sandbox } from "./harness.ts"

const astraIds = ["gpt-6.2-astra", "gpt-6.2-astra-fast", "gpt-6.2-astra-ultrafast"] as const
const controlLimit = { context: 120_000, input: 100_000, output: 20_000 }

test.each([true, false])("OpenAI Astra catalog limits with the plugin policy enabled=%s", async (enabled) => {
  const box = await Sandbox.create({
    pluginOptions: { mcp: false, memory: false, ...(enabled ? {} : { gpt62AstraLimits: false }) },
    env: { OPENAI_API_KEY: "unused", STUB_API_KEY: "unused" },
    providers: {
      openai: {
        models: { ...Object.fromEntries(astraIds.map((id) => [id, {}])), "gpt-6.2-sol": { limit: controlLimit } },
      },
      stub: {
        env: ["STUB_API_KEY"],
        package: "@opencode/ai/providers/openai-compatible",
        settings: { baseURL: "http://127.0.0.1:1/v1" },
        models: { "gpt-6.2-astra": { limit: controlLimit } },
      },
    },
  })
  try {
    await box.start(["openai/gpt-6.2-astra", "stub/gpt-6.2-astra"])
    const { data } = await box.api<{ data: { providerID: string; id: string; limit: typeof controlLimit }[] }>("model.list")
    const limits = new Map(data.map((model) => [`${model.providerID}/${model.id}`, model.limit]))
    for (const id of astraIds) {
      const limit = limits.get(`openai/${id}`)
      expect(limit).toBeDefined()
      const nativeLimit = { context: 728_000, input: 600_000, output: 128_000 }
      if (enabled) expect(limit).toEqual(nativeLimit)
      else expect(limit).not.toEqual(nativeLimit)
    }
    expect(limits.get("openai/gpt-6.2-sol")).toEqual(controlLimit)
    expect(limits.get("stub/gpt-6.2-astra")).toEqual(controlLimit)
  } finally {
    await box.dispose()
  }
}, 120_000)
