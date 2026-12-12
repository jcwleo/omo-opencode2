# Clone From URL — Runtime Design-System Extraction

Use this for an explicit request to match a live site. An example given for inspiration does not imply a clone. The fidelity checklist also applies to a supplied static reference: use the image as-is, not a regenerated version.

## Outcome and stop rule

Record agreed regions, viewport sizes, and states; distinguish exact matches from inspiration and capture only the evidence needed for the scope. Reuse existing primitives and produce a live, accessible UI, not a pasted image. A short fidelity note is enough for a small change.

## Phase 1 — Inspect the reference

For an accessible live page, use available browser tools to inspect the rendered DOM, element bounds, and computed styles at equivalent widths. For a static image, read visible relationships and text; don't claim exact font measurements, hidden states, or breakpoints the image doesn't show. If access or evidence is missing, work from the available reference and identify any assumptions or unverified details.

Sweep the page and read, for every meaningful element and every repeated pattern:

- **Tokens** — color, background, border, font family/size/weight, line-height, letter-spacing, radius, shadow, and spacing (padding/margin/gap). Cluster the repeated values into the token scale.
- **Interaction states** — capture `default/hover/focus/active` (plus disabled/loading/empty/error where they exist) by DRIVING the state, then re-reading the computed style. A system with only the resting state is incomplete.
- **Motion, if requested** — capture timing and sequence as well as settled states, including reduced-motion behavior. A still image is not evidence of motion.
- **Assets** — note their role, aspect ratio, crop, and reserved space. Use supplied or authorized assets when in scope; do not download, generate, or substitute restricted or missing assets by default.
- **Responsive** — re-run the sweep at the `/visual-qa` capture widths (390 with mobile emulation, 1440, 1920) and record what actually changes per breakpoint, so the later compare is like for like.

A compact sweep payload to inject through the browser's evaluate action (extend the recorded fields as needed):

```js
() => {
  const out = [];
  for (const el of document.querySelectorAll("*")) {
    const s = getComputedStyle(el);
    out.push({
      tag: el.tagName,
      color: s.color, background: s.backgroundColor, border: s.borderColor,
      font: s.fontFamily, size: s.fontSize, weight: s.fontWeight,
      lineHeight: s.lineHeight, letterSpacing: s.letterSpacing,
      radius: s.borderRadius, shadow: s.boxShadow,
      padding: s.padding, margin: s.margin, gap: s.gap,
      transition: s.transition, animation: s.animation, transform: s.transform,
    });
  }
  return out;
}
```

## Phase 2 — Write the DESIGN.md contract

Record the relevant observed tokens, layout, content, states, and responsive deltas in a fidelity note or `DESIGN.md`. Label inferred details and intentional differences, including adaptations for accessibility or the project's own content.

## Phase 3 — Clone-code reusable primitives (one at a time)

Build with live components against the agreed scope. Keep essential text and controls semantic; match visual details where supported by evidence. Preserve the current design outside the requested region.

## Phase 4 — Reference-fidelity QA

Compare equivalent viewport, theme, content, and state through `/visual-qa` reference-fidelity mode. Check first the geometry, wrapping, hierarchy, and control placement, then tokens, assets, and relevant states. Exercise motion only where in scope. Check reasonable reflow at unshown widths without calling it a pixel match. Report intentional differences and limits of comparison.

## Anti-patterns

- Treating CSS source or a single screenshot as evidence for states it does not show.
- Inferring hidden interaction behavior without saying so.
- Screenshot-matched one-off — build reusable, token-driven primitives.
- Unapproved asset substitutions or copying assets without permission.
- Comparing desktop and narrow captures as if they showed the same layout.

## Provenance

This runtime-extraction workflow follows the MIT-licensed **[JCodesMore/ai-website-cloner-template](https://github.com/JCodesMore/ai-website-cloner-template)** clone-website approach: browser automation plus a `getComputedStyle` sweep, state/motion/asset capture, spec files, and visual QA. It is a project-original synthesis, not a copy of that template. Do not treat this file as a license to copy any target site's trademarks, brand assets, logos, or proprietary copy — extract the design *system* (tokens, layout grammar, component anatomy, interaction states, motion) and apply it to the user's own product and content.
