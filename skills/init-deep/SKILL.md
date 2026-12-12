---
name: init-deep
description: "Initializes a hierarchical AGENTS.md knowledge base for a project. Use when a repo needs its structure, commands, and conventions documented for agents."
---

# /init-deep

Document how to work in the requested project or subtree. Put shared guidance at the scope root and add a nested `AGENTS.md` only where local rules differ from inherited ones.

## Usage

```
/init-deep                      # Update existing guidance; add files where warranted
/init-deep --create-new         # Redraft in place, keeping applicable instructions
/init-deep --max-depth=2        # Limit directory depth from the scope root (default: 3)
```

Use the user's requested scope; default to the project root if none is given. Count the scope root as depth zero. Read inherited instructions above a requested subtree for context, but do not edit outside the scope or depth limit. Leave excluded, generated, and vendored trees alone unless the user includes them.

## Discover what agents need to know

- Find and read the existing instruction files that govern the scope, including applicable `AGENTS.md` and `CLAUDE.md`. Read every candidate file in full before editing it. Identify which instructions are inherited and which are intentionally local.
- Read project docs, manifests, workspace and tool configuration, and build/test/CI definitions. Trace the entry points and module boundaries that help an agent find the right code. Verify commands and their working directories against actual scripts or CI.
- Ground non-obvious claims in specific files, configs, or symbols. Use language-server definitions/references for symbol relationships, ast-grep for syntactic patterns, and direct source reads when those tools are unavailable or unnecessary. Do not infer rules from directory names or turn isolated comments into project policy without corroboration. Leave unsupported claims out.

## Choose locations and edit

- Put shared conventions and repository navigation at the scope root. Create a nested instruction file only when it adds a verified local command, convention, or constraint that would be misleading or inconvenient at the parent. Directory size or complexity alone is not a reason. Do not duplicate inherited guidance.
- Update existing `AGENTS.md` in place by default. With `--create-new`, draft and review replacement content before editing in place; preserve applicable user-authored instructions and intentional local exceptions in either mode. Do not delete files first, remove existing instruction files, or change `CLAUDE.md` as part of generating `AGENTS.md`.
- Use sections the project needs: a short overview, where to find key entry points or modules, exact development/test/build commands, and project-specific conventions and gotchas. In nested files, explain just what differs locally. Prefer stable paths and commands over counts, generated timestamps, and exhaustive inventories.

## Review the hierarchy

Inspect the resulting diff for scope, preserved instructions, and parent/child conflicts. Check that paths and symbols exist and that command examples agree with the project sources; distinguish commands confirmed from configuration from commands actually run. Summarize what changed and any gaps that affect use.
