# LaTeX delivery

Use this route for requested `.tex` sources or a TeX-built PDF. Start with one Markdown placeholder source for the complete report. `fact fill --format tex` (also selected for a `.tex` input) is only an alias for Markdown substitution: it does not escape TeX or produce TeX. `fact verify --format tex` is unsupported. Do not point the verifier at raw TeX.

## Verify, convert, compile

1. Use `fact fill <report.src.md> --format md --out <report.md>` and `fact verify <report.md> --format md --fill-map <report.md.fill-map.json> --out <fidelity-md.json>` with the run's `--session-dir`. Include the citations, tables, and captions in this verified source. Preserve the original-language quotations and their source links.
2. Use an already available Markdown-to-LaTeX converter or a controlled conversion you can check. Configure the converter for the document class, installed fonts, language, and bibliography as needed. Preserve the substance and `[S<n>]` mapping if they become TeX citation keys. Check escaping, especially `%`, `&`, `_`, math, and non-ASCII characters. Do not blindly combine raw TeX with Markdown fill; do not edit generated claims, quotes, or numbers. Make content changes in the placeholder source, then refill, verify, and convert again.
3. Compile the generated `.tex` in the report directory with an installed engine and packages. Use a Unicode-capable engine with an installed suitable font for CJK. Use an installed build driver or repeat the engine and bibliography passes until cross-references settle. Do not enable shell escape for report content or let a tool silently install or fetch packages. If prerequisites are missing, mark the affected format `blocked_capability` with the reason instead of claiming success or substituting a different output.
4. Read the compiler output for errors, unresolved citations/references, missing glyphs, and overfull content. Open the built PDF or page previews and check page breaks, glyphs, equations, tables, figures, and legibility. Compare the converted content against the verified Markdown: numbers/units, quotation wording, hedges, chart labels, citations and links. Bibliography entries must identify sources actually read, with stable IDs and access dates where applicable. A polish pass must preserve citation attachment.

## Record only what was checked

For each promised edition that is ready after conversion and render inspection, bind the deliverable to the same verified Markdown source:

```bash
node "$SKILL_DIR/scripts/report-tools.mjs" outcome set latex delivered --path "$SESSION_DIR/report.tex" --rendered-from "$SESSION_DIR/report.md" --verified-by "$SESSION_DIR/fidelity-md.json" --session-dir "$SESSION_DIR"
node "$SKILL_DIR/scripts/report-tools.mjs" outcome set pdf delivered --path "$SESSION_DIR/report.pdf" --rendered-from "$SESSION_DIR/report.md" --verified-by "$SESSION_DIR/fidelity-md.json" --session-dir "$SESSION_DIR"
node "$SKILL_DIR/scripts/report-tools.mjs" outcome verify --session-dir "$SESSION_DIR"
```

Each row takes one verification record. Record only the relevant format rows. `outcome verify` checks the deliverable file is present and nonempty and that the record matches the nominated Markdown bytes; it cannot prove the `.tex` or PDF was produced from that source, compiles, retains citations, or renders correctly. Keep the conversion/compile and render evidence separately and report any limitations.
