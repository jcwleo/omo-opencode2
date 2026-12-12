---
name: omo-browser
description: "Interactive browser work: JS-rendered pages, screenshots, web QA, forms and clicks. Uses an isolated omowright browser by default, or an already connected BrowserSkill session after explicit permission when the task needs the user's browser state. Not for plain search or an unblocked static fetch."
---

# Browser

Use the local `shell` tool to run a Bun script that loads the staged library:

```js
const { loadOmowright } = await import("<skill-root>/scripts/omowright.mjs")
const { omowright } = await loadOmowright()
```

- **No user state needed:** use a fresh, task-owned profile with an already installed browser.
  See [owned engine](references/owned-engine/README.md).
- **User state needed:** get explicit permission for the specific account, site, tab and
  actions before connecting or listing tabs. Use only an existing BrowserSkill connection and
  the authorized tab. See [attached session](references/commands.md).
- **Missing setup or declined access:** stop and explain the blocker. Do not start a daemon,
  install software or extensions, pair a browser, or switch profiles as a workaround. See
  [setup requirements](references/install.md).

## Attached session

Use a short, named, unfocused session. If more than one browser is connected, ask the user
which connection to use. Borrow an existing tab only after permission, honor the browser's
confirmation, and return it in `finally`. Freshly read the page before acting; refs are
reissued after reads and go stale after navigation or DOM changes. Always stop the agent
session, without closing or navigating away from an unrelated user's tab.

## Stop conditions and privacy

- Stop automation at a login, OTP, CAPTCHA, access refusal, or permission prompt. Let the
  user handle it themselves in the authorized browser; resume only after they confirm and
  a fresh read verifies that the blocker is gone. A refusal, cancellation, or timeout ends
  that path; do not retry elsewhere or automate the challenge.
- Never inspect, export, inject, log, or transfer credentials, cookies or session state.
  Never launch against, clone, clear, or modify a user's browser profile or settings.
- Keep screenshots and other artifacts scoped to the task; do not capture private or
  unrelated content. Close owned browsers and remove only profiles created for the task.
- For a public archive or a platform's public reader, see `ultimate-browsing`. An archive
  is a dated copy, not evidence that the live page was accessible.

An existing user-managed remote connection follows the same rules; see
[remote](references/remote.md).
