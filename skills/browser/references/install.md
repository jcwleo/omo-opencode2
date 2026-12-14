# Local BrowserSkill setup

For public pages and ordinary QA, use the [owned browser](owned-engine/README.md) directly.
`node "<skill-root>/scripts/browser-doctor.mjs" --json` checks for an installed executable
without contacting BrowserSkill. Do not install a browser or ask for an extension for this.

For authorized local browser access, run this yourself. Add `--browser=<id>` if specified.

```sh
node "<skill-root>/scripts/browser-doctor.mjs" --check-attached --json
```

The doctor checks the CLI, starts an installed local daemon when needed, and reports browser
choices without listing tabs. Respect `BSK_AUTO_START=0`. Never run setup for a [remote](remote.md) connection.

| State | Action |
|---|---|
| `ready` | Select the authorized `browsersConnected[].instanceId` for [the session](commands.md). `browser` is a setup suggestion, not proof of account or instance. Ask only if ambiguous. |
| `choose-browser` | Use the requested browser if listed; otherwise combine the choice with the setup question. Never guess or install into all candidates. |
| `no-cli` / `no-extension` | Get one explicit approval covering the missing BrowserSkill CLI and/or extension registration for the selected browser, then run the installer below. Browser access alone is not installation approval. |
| `enable-extension` | Relay just `humanStep` (e.g. relaunch and enable). After confirmation run the doctor again, not the installer. |
| `no-browser-support` / `no-daemon` / `install-failed` | Report the specific blocker. Do not override local policy, escalate privileges or retry unchanged. |

```sh
node "<skill-root>/scripts/browser-install.mjs" --approved --browser=<id> --json
```

Use the catalog ID (e.g. `chrome`), not the connection ID. The script checks again, installs
only missing components via the bundled runtime's [BrowserSkill](https://github.com/Tencent/BrowserSkill)
integration, and returns exit 2 until ready. Do not repeat a denied request, change browser
policies, edit shell configuration, or accept permissions for the user.
