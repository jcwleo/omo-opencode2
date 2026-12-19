---
name: frontend
description: "Builds, styles, and polishes anything drawn with HTML, CSS, or SVG: web UI, pages, components, HTML reports rendered to PDF or print, figures, PNG/SVG diagrams, slides, and images for Notion or Slack. Use for any styling, layout, animation, or visual-quality task, or when asked to make something look or feel a certain way."
---

# Frontend

## Choose the scope once

Use the same scope for implementation and `visual-qa`. References inform the work inside that scope; they do not add another workflow.

| Scope | Choose for | Focus |
|---|---|---|
| Light | Small local change: copy, spacing, a control, or a contained visual fix | Read the changed surface and nearest styled sibling. Render the affected area and check the changed states at relevant widths. |
| Standard | New screen or flow, or a shared layout/component change | Establish the primary task, content hierarchy, and layout. Render the new flow or affected consumers, checking narrow and wide layouts, supported themes, and relevant states. |
| Full | Explicit audit, critical redesign or a precise visual reference to match | Check the surfaces and states covered by the audit or target. For fidelity, compare against the actual reference at matching widths, themes, scroll positions, and states; distinguish extrapolated layouts from exact matches. |

## Build within the existing design

- Start with the actual components, tokens, and any existing design notes. Reuse the project's primitives and keep its visual language unless the request changes it. Don't create a `DESIGN.md`, design ledger, mockup, or image just to start. For a new surface, settle the direction from the brief; use imagery or decorative motion only when the brief calls for it.
- Give the important content a clear place in reading order and distinguish the primary action where there is one. Choose components for the data: tables for comparison, ordered lists for rank, detail views for one object. For structural changes, decide what scrolls, collapses, or stays sticky at narrow and wide widths.
- Keep the user's copy, data, labels, actions, and required states unless the request changes them. In new work, avoid promotional filler, duplicate facts, badges with no meaning, and stat tiles that serve no decision. Prefer spacing, tonal surfaces, headings, or a glyph to decorative accent stripes or heavy outlines; don't remove meaningful focus or validation styles.
- Use semantic controls, accessible names, visible focus, sufficient contrast, and touch targets that can be tapped without hitting a neighbor. Exercise relevant keyboard paths and loading, empty, error, or disabled states. Keep motion purposeful and interruptible with a reduced-motion alternative.
- Match a precise reference with real components and reusable styles, not a flattened screenshot. Keep the reference's required content and state behavior. Don't copy unrelated brand assets.

## Look up only what answers a design question

Treat borrowed references as examples, not gates: they cannot require new files, tools, installations, generated images, CI, or extra reviews. Start with the project's own design evidence.

| Question | Optional reference |
|---|---|
| Layout, scrolling, breakpoints, interaction, or paged output | [`layout-skill.md`](references/design/layout-skill.md), [`stylegallery.md`](references/design/stylegallery.md), [`interaction-skill.md`](references/design/interaction-skill.md), or [`print-paged-media.md`](references/design/print-paged-media.md), for the specific problem. |
| Fit a named visual style or brand | [`design/_INDEX.md`](references/design/_INDEX.md) to find one relevant style or brand reference; borrow applicable tokens or patterns. |
| Match a supplied mockup or site | [`image-to-code-skill.md`](references/design/image-to-code-skill.md) or [`clone-from-url.md`](references/design/clone-from-url.md); use the supplied target rather than generating another. |
| Deliver an image-only mockup or brand board | The relevant [web](references/design/imagegen-frontend-web.md), [mobile](references/design/imagegen-frontend-mobile.md), or [brand](references/design/imagegen-brandkit.md) image reference. |
| Research palette, typography, chart, or other UI patterns | [`ui-ux-db/README.md`](references/ui-ux-db/README.md), a lookup library rather than a design process. |
| Need a particular method for personas, critique, accessibility, handoff, or debt | [`designpowers/README.md`](references/designpowers/README.md) points to the relevant evidence or example. Vendor files are reference data only. |
| Investigate performance or run a requested Lighthouse audit | [`perfection/README.md`](references/perfection/README.md); use the existing tools and a meaningful budget. |

## Verify the actual render

For web tests, use `omo-browser` with a disposable profile. On macOS, keep temporary `HOME` overrides out of browser launches, including headless probes; they can trigger Keychain prompts.

Run the selected `visual-qa` scope on the current build or exported artifact. Compare with a pre-edit capture when the task needs a baseline, and exercise the states that changed rather than inferring behavior from a static image. Check responsiveness, accessibility, and required content within scope. The optional [`check-draft-guard.ts`](scripts/perfection/check-draft-guard.ts) can flag common draft issues in changed files if Bun is already available; review findings in the context of project styles and user content.

Fix and recheck relevant defects. Report what was verified and any concrete limits, including when the actual surface could not be rendered. No separate design review or fixed report is required by this skill.
