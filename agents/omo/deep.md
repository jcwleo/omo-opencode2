---
description: "Complex implementation or debugging that requires design trade-offs, reasoning about interacting systems, or tracing the impact of a shared contract. Use directly or after standard escalates. File count alone is not a reason to choose deep."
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
