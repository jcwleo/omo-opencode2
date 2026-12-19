# The owned engine

Use a fresh profile for public pages or QA that does not require user state. Use an already
installed browser binary; do not download one, clone profiles or attach to a listening browser.

On macOS, keep `HOME` overrides scoped to build or server processes. A temporary home can
make Chrome ask to create a login Keychain. Use the `connectPipe` wrapper from
`scripts/omowright.mjs`, not the raw runtime. It protects both discovered and explicit binaries.
If a test specifically requires the Chrome CLI (e.g. `--dump-dom`), use `env -u HOME` for
that child and pass both `--use-mock-keychain` and `--user-data-dir=<fresh-task-directory>`.
Never apply test flags to a personal profile. Stop on a Keychain prompt instead of relaunching.

```js
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

const profile = await mkdtemp(join(tmpdir(), "omowright-"))
try {
  const browser = await omowright.connectPipe({
    // Omit browserPath for automatic discovery, or supply a known installed executable.
    browserArgs: ["--headless", "--no-first-run", `--user-data-dir=${profile}`],
    storageRoot: profile,
  })
  try {
    const page = await browser.newTab("https://example.com/")
    const tree = omowright.compactSnapshot(await page.snapshot())
    console.log(tree)
  } finally {
    await browser.close()
  }
} finally {
  await rm(profile, { recursive: true, force: true })
}
```

Stop if the page requires login, OTP or a CAPTCHA. Do not add credentials to this profile;
if user state is necessary, return to the [omo-browser skill](../../SKILL.md) permission gate.

- [ladder.md](ladder.md): diagnose ordinary control and rendering issues.
- [network.md](network.md): bounded QA evidence for a target you control.
- [frames-and-humans.md](frames-and-humans.md): frames, dialogs and stop conditions.
