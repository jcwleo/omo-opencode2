# Browser setup (Web capture)

Capture with omowright from a Bun script run with `shell`. The library is staged inside the `omo-browser` skill;
load it once per session:

```js
const { loadOmowright } = await import("<browser-skill-root>/scripts/omowright.mjs")
const { omowright } = await loadOmowright()
```

## Owned engine (default for QA) - the capture matrix

A browser your code launches, with a task-owned profile, pinned viewport and no user state.
`connectPipe` opens no listening port and reaps the process on `close()`. This example covers a
full matrix. Select only the affected cases for a focused check. `page.screenshot()` is a
PNG of the page itself, so no browser chrome can appear in it.

```js
// Bun script run with `shell`; urls and outDir belong to this QA run.
const { mkdtempSync, rmSync } = await import("node:fs")
const profile = mkdtempSync(`${(await import("node:os")).tmpdir()}/visual-qa-`)
const media = (page, sid, scheme, motion) => page.cdp.send("Emulation.setEmulatedMedia", {
  features: [{ name: "prefers-color-scheme", value: scheme }, { name: "prefers-reduced-motion", value: motion }],
}, sid)
let browser
try {
  browser = await omowright.connectPipe({
    browserArgs: ["--headless", "--no-first-run", `--user-data-dir=${profile}`],
    storageRoot: profile,
  })
  const page = await browser.newTab("about:blank")
  const sid = await page.resolveSessionId()
  for (const [route, url] of Object.entries(urls)) {
    for (const device of ["iphone-14", "desktop-1440"]) {        // 390 @ DPR 3, mobile + touch (overlay scrollbars); 1440 @ DPR 1. Add { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false, hasTouch: false } for page layouts.
      await omowright.emulate(page, device)
      for (const scheme of ["light", "dark"]) {
        await media(page, sid, scheme, "no-preference")
        await page.goto(url, { waitUntil: "load" })               // then wait for the page's own ready state (a locator, waitForURL, network snoop), never a sleep
        await Bun.write(`${outDir}/${route}-${device}-${scheme}-top.png`, await page.screenshot())
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
        await Bun.write(`${outDir}/${route}-${device}-${scheme}-end.png`, await page.screenshot())
      }
    }
  }
  // For motion checks, use the animation's state to compare frames and test reduced motion.
} finally {
  try {
    await browser?.close()
  } finally {
    rmSync(profile, { recursive: true, force: true })
  }
}
```

The skill loader discovers installed Chromium-family browsers. Supply `browserPath` for a specific
installed executable. Do not download a managed browser or set up BrowserSkill for isolated QA.
On macOS, the loader adds `--use-mock-keychain` and removes the browser child's `HOME` override.
Keep any temporary `HOME` confined to non-browser steps. Follow the [owned launch rules](../../browser/references/owned-engine/README.md)
for direct CLI probes too. Stop on a Keychain prompt rather than repeating the capture.

## Attached engine (authenticated pages)

When the capture needs the user's login, follow the [omo-browser skill](../../browser/SKILL.md).
Get permission for the specific site, account, tab and actions before checking connections.
Follow [local setup](../../browser/references/install.md) if needed. Use the authorized
connection and a task-owned tab, never a copy of their profile:

```js
const session = await omowright.connectBrowserSkill({ name: "visual-qa capture", focused: false, browser: approvedInstanceId })
try {
  await session.navigate(url, { waitUntil: "load" })
  await session.resize(1440, 900)                                 // desktop column of the matrix
  await Bun.write(`${outDir}/${route}-1440-top.png`, (await session.screenshot()).buffer)   // { buffer, width, height }
  await session.emulate({ overrides: { width: 390, mobile: true } })  // phone column; `off: true` restores
  await Bun.write(`${outDir}/${route}-390-top.png`, (await session.screenshot()).buffer)
} finally {
  try {
    await session.emulate({ off: true })
  } finally {
    await session.stop()
  }
}
```

Record the actual theme; do not change the user's OS or browser settings for a capture.
Never clear cookies, cache or site data. Stop at login, OTP, CAPTCHA or refusal.
Do not substitute an anonymous capture for an authenticated criterion.

## Capture at a fixed viewport

Match CSS viewport AND PNG dimensions: pin `deviceScaleFactor` through `emulate` (owned) or
`resize` (attached) instead of resizing the PNG to force a pass; a 390-wide capture at desktop
DPR with classic scrollbars is not a phone capture. Wait for the specific page state (a locator,
a `waitForURL`, a `createNetworkSnoop(page).waitFor(...)`), not a sleep, then compare:

```sh
node "$SKILL_DIR/scripts/visual-qa.mjs" image-diff reference.png actual.png
```

Inspect `dimensionsMatch` and `diffRatio`, then inspect the image. Close every browser and session
and the fixture server, even on a failed capture; remove the owned profile in the same `finally`.
