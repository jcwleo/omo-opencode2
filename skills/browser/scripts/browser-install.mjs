#!/usr/bin/env node

import { loadOmowright } from "./omowright.mjs"
import { attachedSetup } from "./browser-setup.mjs"

const browser = process.argv.find((arg) => arg.startsWith("--browser="))?.slice("--browser=".length)
let report
if (!process.argv.includes("--approved") || !browser) {
  report = { state: "approval-required", ready: false, installerRan: false }
} else {
  const { omowright } = await loadOmowright()
  report = await attachedSetup(omowright, { browser, approved: true })
}
console.log(process.argv.includes("--json") ? JSON.stringify(report) : report.humanStep ?? report.state)
if (!report.ready) process.exitCode = 2
