---
name: ultimate-browsing
description: "Finds authorized public alternatives when a web source is unavailable: official platform APIs, platform-native readers and dated archive snapshots. Not for plain search, an unblocked static fetch, or interactive browser work."
---

# Ultimate Browsing

1. Prefer the live public source or its documented public API. For plain search or an
   unblocked static URL, use the configured search or fetch tool instead of this skill.
2. If an official public alternative exists, use it within its access and rate limits.
   See [public data and media references](references/insane-search/README.md) and
   [platform readers](references/agent-reach/README.md). Use only configured tools that
   are actually available in the current session; do not install or reconfigure them.
3. For a public snapshot, see [archives](references/insane-search/cache-archive.md).
   Send only public, non-sensitive URLs to archives or third-party readers. Report the
   origin URL, the actual source URL, live versus snapshot versus proxy provenance, and
   the archive's capture timestamp (not the date you looked it up). An undated copy is
   not a verified dated snapshot; a proxy is not the origin.
4. For authorized interactive work on an accessible page, use the `omo-browser` skill. Use
   an isolated profile unless the task needs the user's state. In that case get explicit
   permission and use only their existing attached browser for the approved scope.

Stop at access denial, rate limits, login, OTP or CAPTCHA. Report the barrier instead
of probing private APIs, changing network or browser identity, or transferring session
state. With an approved existing attached session, the user handles any legitimate
login or challenge themselves; stop if they decline or cannot complete it. Never read
or request credentials, export cookies, clone profiles, or change browser settings.

Close task-owned browser resources and remove only task-owned temporary profiles and
artifacts. Preserve source and capture dates on any result you keep.
