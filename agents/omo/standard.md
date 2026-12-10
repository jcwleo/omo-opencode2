---
description: "Default lane for delegated work: one goal or a set of steps whose decisions the child can settle from the code, tests, and history, even across several files. When unsure, choose standard; a child that meets a decision it cannot settle returns `ESCALATE: deep`, and you re-spawn the same brief on omo/deep with its findings. Mechanical single-file edits go to omo/quick."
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
