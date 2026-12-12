# Frontend performance audits

Use this reference for a performance investigation or a requested performance, SEO, or accessibility audit, not as a second gate for routine UI work. Use the project's existing audit scripts, browser tooling, and budgets. If a needed tool is missing, use an available equivalent or say what could not be measured; do not install packages or browsers, change CI, or contact a deployed environment without authorization.

## Measure against a useful budget

1. Choose the affected route and user task. Use a production build for release comparisons; hold the build mode, device/network profile, data, auth, and cache state constant for before/after measurements. Measure desktop and mobile only when both are relevant.
2. Use the project's budget or pick a metric that answers the question: LCP for slow initial content, CLS for shifting layout, interaction latency for a sluggish action, or transferred JavaScript for a bundle regression. For example, on a route with slow initial content, compare cold mobile runs with the same throttle and check against the agreed LCP limit. Lighthouse scores are clues, not universal pass thresholds. Lab proxies such as Total Blocking Time don't replace interaction measurements or field INP.
3. Inspect the trace or specific audit findings and fix the source. Rerun the affected scenario after a fix, or repeat comparable samples if noise makes the result inconclusive. Stop when the budget or requested comparison is established, not when every score is perfect.
4. Keep features, accessibility, and user content intact. A passing synthetic score doesn't prove that keyboard, screen reader, or responsive behavior works. Use the chosen `visual-qa` scope for rendered checks.

## Existing Lighthouse tools

Use the project's existing Lighthouse harness or a browser's Lighthouse panel when available. For a quick score comparison, the optional local wrapper uses an existing Lighthouse executable on `PATH` or in the current project's `node_modules/.bin` and expects a Chrome installation usable by Lighthouse. Run it from the project directory:

```bash
python3 "$SKILL_DIR/scripts/perfection/lighthouse-audit.py" http://localhost:3000/ --mobile-only
```

The wrapper reports scores for one run per selected preset (both by default). It applies no default threshold; use `--threshold` only for an explicit common category minimum. Use your existing tool's full report or browser trace for metric-specific budgets. A missing executable produces an error without installing anything.

## Diagnose the cause

- **Slow first paint or LCP:** inspect render-blocking CSS/JS, route bundles, font loads, request waterfalls, and hero media. Serve appropriate responsive sizes, reserve media dimensions, and prioritize the LCP asset instead of lazy-loading it.
- **Layout shifts:** reserve space for images, embeds, loading placeholders, and font changes; inspect the shift sources rather than hiding them.
- **Slow interactions:** trace long tasks, expensive listeners, unnecessary hydration, and work coupled to rendering. Defer noncritical work; prefer compositor-friendly motion without removing feedback or content.
- **Third-party work:** measure its request and main-thread costs. Defer it where the user task allows; preserve required consent and functionality.
- **Accessibility and SEO:** use native semantic controls, meaningful headings and alt text, labels, visible focus and contrast. Check relevant metadata, language, title, and canonical URL for pages meant to be indexed. Confirm task-level accessibility separately from automated findings.

For a measured React rendering bottleneck, see [React performance diagnosis](react-perf-tooling.md).
