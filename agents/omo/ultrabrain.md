---
description: "Use when the core problem is exceptionally hard reasoning, such as deriving an algorithm or proving correctness. Give the goal, not steps. Complex implementation belongs to deep."
mode: subagent
permissions:
  - action: "subagent"
    resource: "*"
    effect: deny
  - action: "question"
    resource: "*"
    effect: deny
---
