#!/usr/bin/env node

const message = "Automatic BrowserSkill setup is disabled. Ask the user to configure BrowserSkill themselves before using an attached browser."

if (process.argv.includes("--json")) {
  console.log(JSON.stringify({ ready: false, installerRan: false, humanStep: message }))
} else {
  console.error(message)
}
process.exitCode = 2
