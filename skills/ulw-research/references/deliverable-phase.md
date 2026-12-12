# Artifact delivery and report CLI

Use this reference for a file deliverable using the report gates, not to generate a second edition for a chat answer. `$SKILL_DIR` is the directory containing `SKILL.md`. Invoke `node "$SKILL_DIR/scripts/report-tools.mjs" …` (abbreviated below as `report-tools`). Pass `--session-dir "$SESSION_DIR"` to session commands; `SESSION_DIR` in the environment is an alternative. No bundled command launches a renderer or a model.

## Brief and machine-readable inputs

- Use a run directory such as `.omo/ulw-research/20261212-090000`, with the local start time in `YYYYMMDD-HHMMSS` format as its basename. Keep scope, destination, audience, required formats, and any consequential format choices in `brief.md`. The `outcome init --promised <comma-separated formats> --lane <lane>` options are `pdf`, `docx`, `html`, `md`, `latex`, `slides`, `post`; lanes are `template-strict` (match a supplied template), `template-vibe` (use a named style), `no-format` (no special format), `edit-existing` (revise a complete existing artifact). Promise only the requested or agreed formats. Do not use `init` to reset an existing run.
- `outcome state --deliverable <path>` returns `none` for a missing/empty file, `partial` for `STATUS: draft` within the first five lines or a manifest with a pending row, otherwise `complete`. Pass the session directory if the manifest is not beside the artifact.
- Write one source per line in `sources-ledger.md`, starting in column one with `[S<n>]`, then a space and the plain `https://` or `http://` URL, followed by optional metadata. For local evidence use the path in place of the URL; it counts as a source, not a domain. Do not put bullets before the marker, indent it, or use `[Source N]` (the export coverage counter only reads `[S<n>]`). Use the same ID in citations and snapshots. Briefing domain counts are distinct URL hostnames (with leading `www.` removed), not evidence independence.

```text
[S1] https://example.org/bridge — Bridge specification, accessed 2026-12-12
[S2] ./logs/bridge-test.txt — local output, captured 2026-12-12
```

Keep one unfenced Markdown claim table in `claim-graph.md`. `claims index` reads only `claim_id`, `statement`, `risk tier`, `status`, and membership from the exact `## verified-claims` digest. Other columns such as `fact_ids` and evidence notes are for humans. Use IDs `C<n>`, risk `normal` or `high`, status `supported`, `partial`, `refuted`, or `unresolved`. Escape literal pipes in cells. Only add supported high-risk claims to the digest after reviewing primary evidence, counterevidence, scope, and independence or a justified exception.

```markdown
## verified-claims
- C1: The specification identifies the bridge span.

## Claim table
| claim_id | statement | risk tier | status | fact_ids | evidence |
| --- | --- | --- | --- | --- | --- |
| C1 | The specification identifies the bridge span. | high | supported | F1 | S1: controlling specification for the stated design; not as-built measurement |
```

Run `report-tools claims index "$SESSION_DIR/claim-graph.md" --out "$SESSION_DIR/claims.json"` after changes. In HTML use `data-claim="C1"` on the relevant prose as well as a citation. Markdown uses citation markers and the fill map, not HTML claim-binding attributes: cross-check Markdown's claim status against the table yourself.

## Fidelity policy

Add one `## Fidelity` block in `brief.md` with all seven fields. The example is a locked brief; replace values with the request's scope and policy.

```text
## Fidelity
as of: latest at run start, 2026-12-12 (answered_by: default)
meaning check: off (answered_by: default)
source floor: standard (answered_by: default)
derived numbers: allowed (answered_by: default)
languages: report en; sources en; quotes original (answered_by: default)
identifier classes: none (answered_by: default)
fallback: block-quote (answered_by: default)
```

- Record a version, date, or period for `as of` when relevant; for multiple anchors, tag the evidence and compare scopes explicitly. Prefer `meaning check: on` for consequential paraphrases or translation; use `off` when the deterministic checks plus direct reading suffice.
- `source floor`: `standard`, `primary only`, `pointed only: <comma-separated snapshot IDs, URLs, or paths>`, or `classes: <comma-separated hostname suffixes>`. The gate checks snapshot metadata against the floor, not the credibility of a provenance declaration. Register `--provenance primary|secondary` when known. Nonstandard floors reject facts based on sourceless assumptions. With imported captures use snapshot IDs for pointed web sources: the CLI won't combine a source URL with `--html` or `--text`.
- `derived numbers`: `allowed` or `none` (`none` also bars conversions and assumptions). For translations, set `quotes original with translation beside` in `languages`; see [bindings](fact-ledger.md#writing-and-checking-an-edition). `identifier classes` is recorded, not enforced. The parser requires `fallback: block-quote` or `omit`; do not rely on an automatic retry or fallback. Rewrite from the source or omit unsupported prose yourself.
- Each field ends with `(answered_by: user|default|request)` using one value. An unresolved decision may use `pending (answered_by: pending)` instead. `fact fill`, `verify`, `pairs`, `meaning-check`, `polish-apply`, and `polish-diff` refuse missing or pending fields; resolve them before assembly. Snapshots and normal ledger collection can proceed. Refill when fidelity values change.

## Assemble and verify

1. Snapshot with `source snapshot --id S1` and exactly one of `--url <url>` (plain fetch, not a browser), `--html <file>`, `--text <file>` (optionally `--extractor NAME@VERSION`), or `--command '<argv JSON>' --cwd <dir>` (only for trusted, authorized commands). `--revision` records the anchor. For local examples, import text or HTML; retain a web capture's actual URL and extraction limitations in the sources ledger. Same ID and text is a no-op; new text needs a fresh ID.
2. Register quantities (`fact add --source S1 --find "Span length" --label span_len`) and quotes (`fact quote --source S1 --match "no earlier" --label completion`) from the snapshot. Check the locator and its context. Use the returned IDs in [supported placeholders](fact-ledger.md#writing-and-checking-an-edition). See [Fact ledger](fact-ledger.md) for locators, retraction, and operations, and [Unit rules](unit-rules.md) for derivation limits.
3. Fill and verify each source edition before conversion. Keep the generated `<out>.fill-map.json` beside its edition. Example commands for a prepared brief, ledger, claim index and source:

```bash
node "$SKILL_DIR/scripts/report-tools.mjs" fact fill "$SESSION_DIR/report.src.md" --format md --out "$SESSION_DIR/report.md" --session-dir "$SESSION_DIR"
node "$SKILL_DIR/scripts/report-tools.mjs" fact verify "$SESSION_DIR/report.md" --format md --fill-map "$SESSION_DIR/report.md.fill-map.json" --out "$SESSION_DIR/fidelity-md.json" --session-dir "$SESSION_DIR"
node "$SKILL_DIR/scripts/report-tools.mjs" fact fill "$SESSION_DIR/report.src.html" --format html --out "$SESSION_DIR/report.html" --session-dir "$SESSION_DIR"
node "$SKILL_DIR/scripts/report-tools.mjs" fact verify "$SESSION_DIR/report.html" --format html --out "$SESSION_DIR/fidelity-html.json" --session-dir "$SESSION_DIR"
```

`fact fill --view` previews without writing. `--inline` is HTML-only and inlines local styles/scripts and resolves local image paths; it does not create a fully self-contained result. `fact verify` exits `1` on fidelity blockers or majors; inspect the record even when only minors remain. Usage or I/O errors normally exit `2`. Markdown requires the fill map and uses a limited Markdown projection, not a reader's renderer. Neither raw TeX nor converted documents are verifier inputs.

With `meaning check: on`, run `fact pairs <filled edition>` and give a separate reader the pairs and their `verdict_schema`; use a strong reader for `force_strong` and independent review of potential drift. Feed the verdict files to `fact meaning-check --pairs <pairs.json> --verdicts <file>` (repeat `--verdicts`). Repair confirmed drift and fill, verify, and recheck meaning on the final edition. The session-level meaning record matches one delivered edition/source, not every other edition. For distinct source editions review each as appropriate and keep the record the manifest expects. A `--dispute P<n> --reason <text>` records a dispute, not a waiver; rewrite from the evidence or omit the disputed assertion and verify again.

## Check the final surface

- HTML: prepare `design-spec.md` for the template, palette, and `Lineage: inline` (numbers carry nearby lineage or citation) or `Lineage: section` (cite sections; put chart lineage in captions). If useful, extract a local HTML or Markdown template with `format-extract <reference> --out <design-spec.md>`. Run `check <report.html> --design-spec <design-spec.md>` and inspect its JSON defects even on exit `0`. For layout, run `layout-probe --json`, evaluate its `.source` against the page in an available renderer, save the returned box data, and re-run `check` with `--layout <boxes.json>`. Then inspect the rendered page at the widths readers use.
- Markdown, PDF, DOCX, slides, LaTeX: inspect the edition in its real viewer or inspect page previews. Check the content and citations after conversion, including numbers, units, symbols, charts, and links; catch broken assets, clipped tables, and unreadable text. Use [the LaTeX route](latex-report.md) for `.tex` or a TeX-built PDF. If a renderer or converter is unavailable, say what was not run; do not install it or silently substitute a format.
- Proofread where warranted without changing citations or meaning. Prefer editing the placeholder source and repeating affected checks. For HTML-only text edits, `fact polish-apply <report.html> --edits <file> --out <polished.html>` takes an array of `{before, after, reason}`. Inspect rejected edits, run `fact polish-diff --before <report.html> --after <polished.html>`, then verify and recheck meaning as needed. Never edit a filled fact by hand.
- Record relevant results via `outcome gate <static|fidelity|layout|visual|proofread> <pass|fail|not_run> --reason <text>`; a `fidelity not_run` reason is mandatory and does not waive existing ledger or record requirements. `outcome render <preview.png> --page N` records a preview path; it does not inspect the preview. If useful, use `repair decide --state <repair-state.json> --defects <record>` (repeat `--defects`, pass actual `--artifact-bytes` and `--renders`). A repair stop decision never overrides the fidelity barrier.

## Resolve delivery

Use `outcome set <format> delivered --path <edition> --verified-by <record>` for a checked direct edition. For a converted edition add `--rendered-from <verified source>` and reference that source's record. This compares the record to the nominated **source bytes**, not to the converted content, path history, or render; verify those separately as above. Use `blocked_capability`, `skipped`, or `failed` with `--reason <text>` when a promise cannot be delivered. Do not present a skipped or blocked edition as complete.

Run `outcome verify` (pending/missing/empty deliverables and the fidelity barrier), then `outcome finish` (fidelity barrier and timestamp), then `outcome briefing` if useful for verified counts and statuses. `outcome set` and `outcome finish` on their own do not establish that the promises are resolved. Give the reader the result, the checked files, and material limitations in a natural summary.
