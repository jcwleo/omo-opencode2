---
name: omo-browser
description: "Interactive browser work: JS-rendered pages, screenshots, web QA, console and network debugging, forms and clicks. Automatically finds an installed browser for isolated work or connects to an authorized signed-in browser. Not for plain search or an unblocked static fetch."
---

# Browser

Use the local `shell` tool to run a Bun script that loads the staged library:

```js
const { loadOmowright } = await import("<skill-root>/scripts/omowright.mjs")
const { omowright } = await loadOmowright()
```

- **Public pages, QA and debugging:** use [a fresh profile](references/owned-engine/README.md).
  `connectPipe` automatically finds an installed browser. Even [console and network diagnostics](references/owned-engine/network.md)
  need no extension. Do not request BrowserSkill setup for these tasks.
- **User state needed:** honor explicit permission in the request for the site, account,
  actions and any existing tab. Ask only for missing scope before checking connections.
  Run `node "<skill-root>/scripts/browser-doctor.mjs" --check-attached --json` locally.
  It can start the installed daemon. If not ready, follow [automatic setup](references/install.md).
  Handle setup yourself; get one approval for missing software, not one per step.

**macOS test launches:** isolate Chrome with a fresh `--user-data-dir`, not a temporary `HOME`.
Use the loader's `connectPipe` even for headless diagnostics: it strips `HOME` from the child
environment and adds `--use-mock-keychain`. For a necessary direct launch, apply the
[same safeguards](references/owned-engine/README.md). If a Keychain prompt appears, stop
the test and report it; do not retry, enter a password or change Keychain settings.

## Attached session

Use a short, named, unfocused [session](references/commands.md) on the authorized instance.
Ask only if the choice is ambiguous. Borrow an existing tab only after permission, honor the browser's
confirmation, and return it in `finally`. Freshly read the page before acting; refs are
reissued after reads and go stale after navigation or DOM changes. Always stop the agent
session, without closing or navigating away from an unrelated user's tab.

## Stop conditions and privacy

- Stop automation at a login, OTP, CAPTCHA, access refusal, or permission prompt. Let the
  user handle it themselves in the authorized browser; resume only after they confirm and
  a fresh read verifies that the blocker is gone. A refusal, cancellation, or timeout ends
  that path; do not retry elsewhere or automate the challenge.
- Never inspect, export, inject, log, or transfer credentials, cookies or session state.
  Never launch against, clone or clear a user's profile. Only change the approved extension registration.
- Keep screenshots and other artifacts scoped to the task; do not capture private or
  unrelated content. Close owned browsers and remove only profiles created for the task.
- For a public archive or a platform's public reader, see `ultimate-browsing`. An archive
  is a dated copy, not evidence that the live page was accessible.

An existing user-managed remote connection follows the same rules; see
[remote](references/remote.md).
