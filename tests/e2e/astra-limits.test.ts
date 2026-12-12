import { expect, test } from "bun:test"
import { Sandbox } from "./harness.ts"

const astra62 = ["gpt-6.2-astra", "gpt-6.2-astra-fast", "gpt-6.2-astra-ultrafast"] as const
const astra63 = ["gpt-6.3-astra", "gpt-6.3-astra-fast"] as const
const controlLimit = { context: 120_000, input: 100_000, output: 20_000 }
const expandedLimit = { context: 728_000, input: 600_000, output: 128_000 }

test.each([
  [true, true],
  [false, true],
  [true, false],
  [false, false],
])("OpenAI Astra catalog limits with 6.2=%s and 6.3=%s", async (enable62, enable63) => {
  const astraIds = [...astra62, ...astra63]
  const box = await Sandbox.create({
    pluginOptions: {
      mcp: false,
      memory: false,
      ...(enable62 ? {} : { gpt62AstraLimits: false }),
      ...(enable63 ? {} : { gpt63AstraLimits: false }),
    },
    env: { OPENAI_API_KEY: "unused", STUB_API_KEY: "unused" },
    providers: {
      openai: {
        models: { ...Object.fromEntries(astraIds.map((id) => [id, {}])), "gpt-6.2-sol": { limit: controlLimit } },
      },
      stub: {
        env: ["STUB_API_KEY"],
        package: "@opencode/ai/providers/openai-compatible",
        settings: { baseURL: "http://127.0.0.1:1/v1" },
        models: Object.fromEntries(astraIds.map((id) => [id, { limit: controlLimit }])),
      },
    },
  })
  try {
    await box.start(["openai/gpt-6.2-astra", "openai/gpt-6.3-astra", "stub/gpt-6.3-astra"])
    const { data } = await box.api<{ data: { providerID: string; id: string; limit: typeof controlLimit }[] }>("model.list")
    const limits = new Map(data.map((model) => [`${model.providerID}/${model.id}`, model.limit]))
    for (const [ids, enabled] of [[astra62, enable62], [astra63, enable63]] as const) {
      for (const id of ids) {
        const limit = limits.get(`openai/${id}`)
        expect(limit).toBeDefined()
        if (enabled) expect(limit).toEqual(expandedLimit)
        else expect(limit).not.toEqual(expandedLimit)
        expect(limits.get(`stub/${id}`)).toEqual(controlLimit)
      }
    }
    expect(limits.get("openai/gpt-6.2-sol")).toEqual(controlLimit)
  } finally {
    await box.dispose()
  }
}, 120_000)
