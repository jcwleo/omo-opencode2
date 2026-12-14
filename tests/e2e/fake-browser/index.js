// Exercise the bundled browser catalog, registration and IPC against a temporary home.
import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import * as runtime from "../../../skills/browser/runtime/omowright/index.js"

export { BskIpcClient, connectBrowserSkill } from "../../../skills/browser/runtime/omowright/index.js"

const home = process.env.HOME
const bskBin = join(home, ".local", "bin", "bsk")
const catalog = {
  home,
  platform: "darwin",
  exists: (path) => path === "/Applications/Google Chrome.app" || path === "/Applications/Microsoft Edge.app",
}

export function bskDoctor(options) {
  return runtime.bskDoctor({ ...catalog, ...options, signals: {}, bskBin })
}

export async function installBskCli() {
  if (process.env.FAIL_INSTALL) return { installed: false, code: 17 }
  await mkdir(join(home, ".local", "bin"), { recursive: true })
  await writeFile(bskBin, `#!/bin/sh
case "$1" in
  --version) echo 'bsk 1.0' ;;
  status) printf '{"sock_path":"%s/daemon.sock"}' "$HOME" > "$HOME/daemon.json" ;;
  *) exit 1 ;;
esac
`, { mode: 0o700, flag: "wx" })
  return { installed: true, bskBin }
}

export function registerExternalExtension({ browser }) {
  return runtime.registerExternalExtension({ platform: "darwin", browser })
}

export function detectBrowsers() {
  return [{ binary: join(home, "missing") }, { binary: process.execPath }]
}

export function connectPipe({ browserPath }) {
  return { browserPath }
}
