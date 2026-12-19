import { expect, test } from "bun:test"
import { execFile } from "node:child_process"
import { existsSync } from "node:fs"
import { mkdtemp, rm, unlink } from "node:fs/promises"
import { createServer } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"

const scripts = join(import.meta.dir, "../../skills/browser/scripts")
const doctor = [join(scripts, "browser-doctor.mjs"), "--json"]
const attached = [...doctor, "--check-attached"]
const install = [join(scripts, "browser-install.mjs"), "--json"]
const approved = [...install, "--approved", "--browser=chrome"]

async function sandbox() {
  const home = await mkdtemp(join(tmpdir(), "bsk-"))
  const daemon = join(home, "daemon.json")
  const cli = join(home, ".local/bin/bsk")
  const calls: string[] = []
  const browsers: { instance_id: string; browser_name: string }[] = []
  const server = createServer((socket) => {
    let frame = ""
    socket.on("data", (data) => {
      frame += data
      if (!frame.includes("\n")) return
      const { id, method } = JSON.parse(frame)
      calls.push(method)
      const result = method === "system.status" ? { browsers, sessions: [{ name: "private-session" }] } : { session_id: "test" }
      socket.end(JSON.stringify({ id, result }) + "\n")
    })
  })
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject)
    server.listen(join(home, "daemon.sock"), resolve)
  })

  function run(args: string[], code = 0, extra = {}) {
    return new Promise<unknown>((resolve, reject) => {
      execFile("node", args, {
        cwd: scripts,
        env: { PATH: process.env.PATH, HOME: home, BSK_HOME: home, OMOWRIGHT_ROOT: join(import.meta.dir, "fake-browser"), ...extra },
        timeout: 5000,
      }, (error, stdout, stderr) => {
        if ((error?.code ?? 0) !== code) return reject(error ?? new Error(`Expected exit ${code}: ${stdout} ${stderr}`))
        if (stdout.includes("private-session")) return reject(new Error("Leaked a daemon session"))
        try { resolve(JSON.parse(stdout)) } catch (cause) { reject(cause) }
      })
    })
  }
  return {
    run, calls, browsers, cli, daemon,
    async [Symbol.asyncDispose]() {
      await new Promise<void>((resolve) => server.close(() => resolve()))
      await rm(home, { recursive: true, force: true })
    },
  }
}

test("public browsing discovers a binary without touching BrowserSkill or launching a default profile", async () => {
  await using box = await sandbox()
  const check = await box.run(doctor)
  expect(check).toMatchObject({ state: "ready", browserPath: expect.any(String) })
  const launch = await box.run(["--input-type=module", "-e", `
    import { loadOmowright } from "./omowright.mjs"
    const { omowright } = await loadOmowright()
    const blocked = await omowright.connectPipe({}).then(() => false, () => true)
    const auto = await omowright.connectPipe({ browserArgs: ["--user-data-dir=/fixture"] })
    const explicit = await omowright.connectPipe({ browserPath: "/chosen", browserArgs: ["--user-data-dir=/fixture"] })
    console.log(JSON.stringify({ blocked, auto: auto.browserPath === process.execPath, explicit: explicit.browserPath }))
  `])
  expect(launch).toEqual({ blocked: true, auto: true, explicit: "/chosen" })
  expect(box.calls).toEqual([])
  expect(existsSync(box.cli)).toBe(false)
})

test.each(["darwin", "linux"])("owned browser launch isolates Keychain only on macOS (%s)", async (platform) => {
  await using box = await sandbox()
  const result = await box.run(["--input-type=module", "-e", `
    import { loadOmowright } from "./omowright.mjs"
    const { omowright } = await loadOmowright()
    Object.defineProperty(process, "platform", { value: ${JSON.stringify(platform)} })
    const home = process.env.HOME
    const browserArgs = Object.freeze(["--headless", "--user-data-dir=/fixture"])
    const auto = await omowright.connectPipe({ browserArgs })
    const inherited = auto.spawnOptions?.env ?? process.env
    const env = Object.freeze({ HOME: "/temporary-home", KEEP: "yes" })
    const explicit = await omowright.connectPipe({
      browserPath: "/chosen",
      browserArgs: [...browserArgs, "--use-mock-keychain"],
      spawnOptions: Object.freeze({ cwd: "/fixture", env }),
    })
    const noProfile = await omowright.connectPipe({ browserPath: "/chosen" }).then(
      launch => launch.browserPath, () => "blocked",
    )
    const invalid = await Promise.all([
      ["--user-data-dir="], ["--", ...browserArgs], [...browserArgs, "--user-data-dir="],
    ].map(args => omowright.connectPipe({ browserArgs: args }).then(() => false, () => true)))
    console.log(JSON.stringify({
      args: auto.browserArgs, home: "HOME" in inherited ? inherited.HOME === home : "unset",
      keptPath: inherited.PATH === process.env.PATH, parentUnchanged: process.env.HOME === home,
      explicit, noProfile, invalid,
    }))
  `])
  const mac = platform === "darwin"
  const args = ["--headless", "--user-data-dir=/fixture"]
  expect(result).toEqual({
    args: mac ? [...args, "--use-mock-keychain"] : args,
    home: mac ? "unset" : true, keptPath: true, parentUnchanged: true,
    explicit: {
      browserPath: "/chosen",
      browserArgs: [...args, "--use-mock-keychain"],
      spawnOptions: { cwd: "/fixture", env: mac ? { KEEP: "yes" } : { HOME: "/temporary-home", KEEP: "yes" } },
    },
    noProfile: mac ? "blocked" : "/chosen",
    invalid: [true, true, true],
  })
})

test("installation requires approval and a detected target before making changes", async () => {
  await using box = await sandbox()
  expect(await box.run(attached)).toMatchObject({ state: "choose-browser" })
  expect(await box.run([...attached, "--browser=chrome"])).toMatchObject({ state: "no-cli" })
  for (const option of ["--browser=chrome", "--approved"]) {
    expect(await box.run([...install, option], 2)).toMatchObject({ state: "approval-required" })
  }
  expect(await box.run([...install, "--approved", "--browser=brave"], 2)).toMatchObject({ state: "choose-browser" })
  expect(await box.run(approved, 2, { FAIL_INSTALL: "1" })).toMatchObject({ state: "install-failed", code: 17 })
  expect(existsSync(box.cli)).toBe(false)
  expect(existsSync(box.daemon)).toBe(false)
  expect(box.calls).toEqual([])
})

test("one approval sets up only the selected browser, then the doctor starts the CLI without reinstalling", async () => {
  await using box = await sandbox()
  expect(await box.run(approved, 2)).toMatchObject({
    state: "enable-extension", installerRan: true, registered: true, humanStep: expect.any(String),
  })
  expect(await box.run([...attached, "--browser=edge"])).toMatchObject({ state: "no-extension" })
  expect(await box.run(approved, 2)).toMatchObject({ state: "enable-extension", installerRan: false })
  await unlink(box.daemon)
  expect(await box.run(attached, 0, { BSK_AUTO_START: "0" })).toMatchObject({ state: "no-daemon" })
  expect(existsSync(box.daemon)).toBe(false)
  box.browsers.push({ instance_id: "target", browser_name: "Chrome" })
  expect(await box.run(attached)).toMatchObject({
    state: "ready", installerRan: false, browsersConnected: [{ instanceId: "target", name: "Chrome" }],
  })
  expect(box.calls.every((method) => method === "system.status")).toBe(true)
  await unlink(box.daemon)
  expect(await box.run(["--input-type=module", "-e", `
    import { loadOmowright } from "./omowright.mjs"
    const { omowright } = await loadOmowright()
    const session = await omowright.connectBrowserSkill({ name: "test", browser: "target" })
    try { console.log(JSON.stringify(session.sessionId)) } finally { await session.stop() }
  `])).toBe("test")
  expect(box.calls.slice(-3)).toEqual(["system.status", "session.start", "session.stop"])
})
