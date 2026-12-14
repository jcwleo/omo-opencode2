#!/usr/bin/env node
import { installedBrowser, loadOmowright } from "./omowright.mjs"
import { attachedSetup } from "./browser-setup.mjs"

const { omowright } = await loadOmowright()
let report
if (process.argv.includes("--check-attached")) {
  const browser = process.argv.find((arg) => arg.startsWith("--browser="))?.slice("--browser=".length)
  report = await attachedSetup(omowright, { browser })
} else {
  const browserPath = installedBrowser(omowright)
  report = browserPath ? { state: "ready", browserPath } : { state: "no-browser-support" }
}
console.log(process.argv.includes("--json") ? JSON.stringify(report) : report.state)
