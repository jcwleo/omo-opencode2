---
description: "Read-only system design advice, interface boundaries and trade-offs. Give the decision to resolve and the constraints."
mode: subagent
permissions:
  - action: "*"
    resource: "*"
    effect: deny
  - action: "glob"
    resource: "*"
    effect: allow
  - action: "grep"
    resource: "*"
    effect: allow
  - action: "lsp_diagnostics"
    resource: "*"
    effect: allow
  - action: "lsp_find_references"
    resource: "*"
    effect: allow
  - action: "lsp_goto_definition"
    resource: "*"
    effect: allow
  - action: "lsp_symbols"
    resource: "*"
    effect: allow
  - action: "read"
    resource: "*"
    effect: allow
  - action: "read"
    resource: "*.env"
    effect: ask
  - action: "read"
    resource: "*.env.*"
    effect: ask
  - action: "read"
    resource: "*.env.example"
    effect: allow
---
