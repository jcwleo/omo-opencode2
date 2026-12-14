// Local BrowserSkill only. Never include daemon sessions, profile paths, or installer logs in reports.
export async function attachedSetup(omowright, { browser, approved = false }) {
  let report = await omowright.bskDoctor({ browser })
  let installerRan = false

  function result(state, extra = {}) {
    return {
      state,
      ready: state === "ready",
      installerRan,
      cliInstalled: report.cli.installed,
      daemonRunning: report.daemon.running,
      browser: report.primary?.id ?? null,
      browsersConnected: report.browsersConnected.map(({ instance_id, browser_name }) => ({
        instanceId: instance_id, name: browser_name,
      })),
      ...extra,
    }
  }

  if (report.ready) return result("ready")
  const canStart = process.env.BSK_AUTO_START !== "0"
  const startDaemon = () => omowright.bskDoctor({
    browser,
    client: new omowright.BskIpcClient(),
    waitForBrowserMs: 2500,
  })
  if (!report.daemon.running && (!canStart || report.daemon.code !== "no_daemon")) {
    return result("no-daemon", { code: report.daemon.code })
  }
  if (!report.daemon.running && report.cli.installed) {
    report = await startDaemon()
    if (report.ready) return result("ready")
    if (!report.daemon.running) return result("no-daemon", { code: report.daemon.code })
  }

  const candidates = report.browsers.map(({ id, label }) => ({ id, label }))
  if (!candidates.length) return result("no-browser-support")
  if (!candidates.some(({ id }) => id === report.primary?.id) || report.identification.needsChoice) {
    return result("choose-browser", { candidates })
  }
  const authorized = approved && browser === report.primary.id
  if (!report.daemon.running) {
    if (!authorized) return result("no-cli")
    installerRan = true
    const install = await omowright.installBskCli()
    if (!install.installed) return result("install-failed", { code: install.code })
    report = await startDaemon()
    if (report.ready) return result("ready")
    if (!report.cli.installed || !report.daemon.running) return result("no-daemon", { code: report.daemon.code })
    if (report.primary?.id !== browser || !report.browsers.some(({ id }) => id === browser)) {
      return result("choose-browser", { candidates: report.browsers.map(({ id, label }) => ({ id, label })) })
    }
  }

  if (report.primary.extensionRegistered) return result("enable-extension", { humanStep: report.nextStep })
  if (!authorized) return result("no-extension")
  const registration = await omowright.registerExternalExtension({ browser: report.primary })
  return result("enable-extension", {
    registered: registration.registered,
    reason: registration.reason,
    humanStep: registration.humanStep,
  })
}
