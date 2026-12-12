# Figures and render checks

Choose a visual for what the reader needs to see: a chart for a comparison or trend, a diagram for relationships or a process, a reference capture for appearance. A plain cited answer need not have a visual. The HTML `check` command can flag a text-only report as `report_without_visual` (major, not a blocker); review that in context rather than adding a decorative chart.

## Evidence-backed figures

- Export chart data using `node "$SKILL_DIR/scripts/report-tools.mjs" fact export --csv --out "$SESSION_DIR/assets/chart.csv" --session-dir "$SESSION_DIR"`. Plot only the relevant ledger values; check labels, units, periods, and categories against the source. For gated HTML, keep numeric SVG labels as text, set `data-chart-source="assets/chart.csv"` on the figure, and put tick labels inside `<g class="ticks" data-tick-step="…" data-tick-min="…" data-tick-max="…">` using the actual numeric grid. Review the chart in the final viewer even if the lineage gate passes.
- Make captions identify the claim, source, and any assumptions. Give substantive images descriptive alt text. Use figure wrappers and avoid layouts that crop or distort the evidence. Label series directly or with distinct markers so color isn't the only signal.
- Use an available diagram renderer or an explicitly controlled SVG. Inspect the exported figure where it will be read; diagram source is not a rendered figure. Refer to real source media with a cited link and timestamp or a captioned excerpt when useful. Label illustrations as such and never substitute them for data or reference evidence.
- Confirm referenced assets exist and are legible in the final format. Inspect relevant widths for web output and page breaks for print. See [Delivery and report CLI](deliverable-phase.md) for static and layout checks.

## Compare a reproduction with its source

Choose source moments or regions that distinguish success from a plausible but wrong reproduction. Capture real source frames and render the output at matching times, viewpoints, framing and dimensions as far as possible. Use authorized material and tools already available. Place matching pairs side by side with source link, time or region, and a caption noting visible differences. Inspect the pairs, fix material discrepancies, and compare again where the fix matters. Keep the comparisons necessary to support the conclusion and report unresolved differences or inaccessible reference material.
