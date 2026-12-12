#!/usr/bin/env node
import { loadOmowright } from "./omowright.mjs"

if (!process.argv.includes("--check-attached")) {
  console.error("No checks ran. Use --check-attached only after explicit permission to check the existing BrowserSkill connection.")
  process.exitCode = 2
} else {
  const { omowright } = await loadOmowright()
  const client = new omowright.BskIpcClient({ autoStart: false })
  try {
    const status = await client.call("system.status", { wait_for_browser_ms: 0 })
    const browsersConnected = (status.browsers ?? []).map(({ instance_id, browser_name }) => ({
      instanceId: instance_id,
      name: browser_name,
    }))
    const state = browsersConnected.length ? "ready" : "no-extension"
    console.log(process.argv.includes("--json")
      ? JSON.stringify({ state, browsersConnected })
      : state)
  } catch (error) {
    if (!(error instanceof omowright.BskRpcError) || error.code !== "no_daemon") throw error
    const state = "no-daemon"
    console.log(process.argv.includes("--json")
      ? JSON.stringify({ state, browsersConnected: [] })
      : state)
  }
}
