# Attached engine prerequisites

The user must already have BrowserSkill's CLI, daemon and browser extension configured.
If the authorized connection is unavailable, stop and tell the user which prerequisite is
missing. The user can choose to configure it themselves from the
[upstream BrowserSkill project](https://github.com/Tencent/BrowserSkill).

Do not install or upgrade software, start a daemon, register an extension, change browser
policies or permissions, edit shell config, or inspect local browser profiles to find a match.
The legacy `scripts/browser-install.mjs` entry point only reports this requirement.

After explicit permission to check an existing attached connection, use
`node "<skill-root>/scripts/browser-doctor.mjs" --check-attached --json` to check the running
daemon. It does not start anything or inspect profile files. Ask the user to select the
connection if more than one is returned; detection is not authorization.
