import { expect, test } from "bun:test"
import { Sandbox } from "./harness.ts"

const astra62 = ["gpt-6.2-astra", "gpt-6.2-astra-fast", "gpt-6.2-astra-ultrafast"] as const
const astra63 = ["gpt-6.3-astra", "gpt-6.3-astra-fast"] as const
const sol62 = ["gpt-6.2-sol", "gpt-6.2-sol-fast", "gpt-6.2-sol-ultrafast"] as const
const controlLimit = { context: 120_000, input: 100_000, output: 20_000 }
const targetLimit = { context: 600_000, input: 472_000, output: 128_000 }

test.each([
  [true, true, true],
  [false, true, true],
  [true, false, true],
  [false, false, true],
  [true, true, false],
  [false, true, false],
  [true, false, false],
  [false, false, false],
])("OpenAI limits: Astra 6.2=%s, Astra 6.3=%s, Sol 6.2=%s", async (enableAstra62, enableAstra63, enableSol62) => {
  const modelIds = [...astra62, ...astra63, ...sol62]
  const box = await Sandbox.create({
    pluginOptions: {
      mcp: false,
      memory: false,
      ...(enableAstra62 ? {} : { gpt62AstraLimits: false }),
      ...(enableAstra63 ? {} : { gpt63AstraLimits: false }),
      ...(enableSol62 ? {} : { gpt62SolLimits: false }),
    },
    env: { OPENAI_API_KEY: "unused", STUB_API_KEY: "unused" },
    providers: {
      openai: {
        models: { ...Object.fromEntries(modelIds.map((id) => [id, {}])), "gpt-6.1-sol": { limit: controlLimit } },
      },
      stub: {
        env: ["STUB_API_KEY"],
        package: "@opencode/ai/providers/openai-compatible",
        settings: { baseURL: "http://127.0.0.1:1/v1" },
        models: Object.fromEntries(modelIds.map((id) => [id, { limit: controlLimit }])),
      },
    },
  })
  try {
    await box.start(["openai/gpt-6.2-astra", "openai/gpt-6.3-astra", "openai/gpt-6.2-sol", "stub/gpt-6.3-astra"])
    const { data } = await box.api<{ data: { providerID: string; id: string; limit: typeof controlLimit }[] }>("model.list")
    const limits = new Map(data.map((model) => [`${model.providerID}/${model.id}`, model.limit]))
    for (const [ids, enabled] of [[astra62, enableAstra62], [astra63, enableAstra63], [sol62, enableSol62]] as const) {
      for (const id of ids) {
        const limit = limits.get(`openai/${id}`)
        expect(limit).toBeDefined()
        if (enabled) expect(limit).toEqual(targetLimit)
        else expect(limit).not.toEqual(targetLimit)
        expect(limits.get(`stub/${id}`)).toEqual(controlLimit)
      }
    }
    expect(limits.get("openai/gpt-6.1-sol")).toEqual(controlLimit)
  } finally {
    await box.dispose()
  }
}, 120_000)
