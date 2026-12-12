# ATTRIBUTION / NOTICE

This skill (`ulw-research`, authored natively for omo-senpi) is authored by
the oh-my-openagent project. Design ideas are adapted from the third-party
projects credited below. No third-party source is vendored here — only ideas
are adapted into this skill's prompt contract.

---

## 1. insane-research (fivetaku) — inspiration for the claim-graph verification gate

The non-code claim-graph verification gate (primary evidence, a counter-search,
and independent corroboration or a documented single-source exception) is
inspired by the data-flow-lock verification design in
**insane-research** by fivetaku.

- Source: https://github.com/fivetaku/insane-research
- License: MIT (declared in the project's `README.md`).
- **What is adapted:** the IDEA only — a verification gate whose output is the sole
  allowlist the synthesis draws from, so skipping verification leaves nothing to
  synthesize. No insane-research code is copied or redistributed.

```
MIT License

Copyright (c) 2026 renocrypt
```

## 2. latex-paper-skills (yunshenwuchuxun) — citation verification + prose rhythm discipline

The verified-citation contract in `references/latex-report.md` (every bibliography
entry traces to a source actually retrieved during the run, and edits preserve
citation attachment) is inspired by the gated
citation-verification workflow and the `latex-rhythm-refiner` skill in
**latex-paper-skills**.

- Source: https://github.com/yunshenwuchuxun/latex-paper-skills (snapshot d0f1061, 2026-03-25)
- License: MIT (Copyright (c) 2026 renocrypt; declared in the project's `LICENSE`).
- **What is adapted:** IDEAS only — no code, templates, or text are copied or
  redistributed. The upstream skills are agent-oriented prompt specs with Python
  validators; this skill translates the concepts into a runtime-agnostic reference
  read by the assembly lane.

## 3. latex-document-skill (ndpvt-web) — compile loop and page previews

The multi-pass compile loop, log inspection, Unicode-aware engine choice, and
page previews in `references/latex-report.md` are inspired by
**latex-document-skill**.

- Source: https://github.com/ndpvt-web/latex-document-skill (snapshot 54279f7, 2026-08-08)
- License: MIT.
- **What is adapted:** IDEAS only — no code, templates, or text are copied or
  redistributed. The upstream compile script and templates are not vendored; the
  reference describes the equivalent loop in plain shell + LaTeX.
