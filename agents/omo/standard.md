---
description: "Default for one feature, fix or refactor that existing patterns can guide, even across many files. Specify one outcome, owned paths and success criteria. Prefer a matching specialist; when unsure, choose standard. If the result starts with `ESCALATE: deep`, send the original brief and findings to omo/deep."
mode: subagent
permissions:
  - action: "subagent"
    resource: "*"
    effect: deny
  - action: "subagent"
    resource: "omo/explore"
    effect: allow
  - action: "subagent"
    resource: "omo/librarian"
    effect: allow
  - action: "question"
    resource: "*"
    effect: deny
---
