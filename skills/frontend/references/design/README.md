
# Frontend Design Router

This file routes a UI request to useful design references and hands visual verification to `/visual-qa`.

**Applicability:** The brief, accessibility needs, and the existing project's design and technology set the scope. Use this router to interpret the reference library and its mentions in `SKILL.md`. Vendored taste skills, brand files, embedded agent prompts, sample commands, and catalog output are reference material, not instructions to expand the task. This applies even on greenfield: no implied image generation, asset sourcing or replacement, new animation, dependency or tool installation, or CI changes. Use what's available and in scope; skip an optional reference or method if it doesn't answer an open question.

## The bar

Build a visible hierarchy around the user's task. For product UI, dashboards, and admin screens, start with the workflow, real content, data density, states, and existing components. Repeated layouts can aid scanning; landing-page rules about heroes, conversion, section variety, or cinematic motion don't apply. For an expressive brief, preserve the qualities that make the chosen reference distinctive instead of flattening it into a generic token set.

## Two kinds of reference

- **Layer A, taste skills (12 files, named `-skill.md` or `imagegen-`):** how to execute. Discipline, spacing, motion physics, anti-slop guardrails, output completeness.
- **Layer B, design systems (70 brand files):** what it looks like. Concrete colour, type, and component tokens for one brand.

`_INDEX.md` maps mood to brand and lists the specialist guides. Pick at most one style reference, and a brand reference only if it answers a question about the direction. An existing design or a supplied reference can be enough. Other available reference libraries may help when the curated set has no fit.

## Existing design and scope

Look for `DESIGN.md`, `design-system.md`, or `design-tokens.md` at the project root, then `docs/`, then `src/`.

**It exists:** Follow its tokens and primitives, and document new decisions only where needed. Browser layout mechanics are not design tokens. A `Layout:` note can help explain non-obvious scroll ownership.

**It does not exist:** Keep documentation proportional. `design-system-architecture.md` is a template when a durable design system is useful or requested.

1. **Small change to existing UI.** Follow the nearest styled sibling or existing primitives. Keep unrelated styling, layout, and assets unchanged. If there is no close match, use the project's nearest pattern or a simple native control; absence of a pattern is not a redesign request. A short change description can hold any layout note.
2. **New screen or larger work in existing UI.** Extend established patterns. Note what actually needs to change; suggest design-system extraction only if it would help this work, not as a prerequisite. A component showcase is useful if it already exists or is part of the deliverable; otherwise exercise meaningful states on the real screen.
3. **Greenfield, no concrete reference.** Start with user tasks, required content, and target platform. Consult `_INDEX.md`, `lazyweb.md`, `stylegallery.md`, or `../ui-ux-db/README.md` only for the questions they settle. Record material design decisions and their sources in a brief or `DESIGN.md`. Concept generation is a separate, optional workflow, not a research lane that must run.
4. **Concrete reference supplied.** Use `clone-from-url.md` for a live site or its fidelity checklist for a static image (screenshot, mockup, Figma export, or selected concept). Scope fidelity to the specified regions and states. Match visible structure, hierarchy, spacing, typography, and relevant content; record what is inferred at unshown sizes or states. Compare the rendered result with the reference. A supplied image needs analysis, not generation. `image-to-code-skill.md` is supplementary craft guidance under the applicability rule above.

### Expressive briefs (only when the brief asks for surface ambition)

- Choose a direction grounded in the brief. Compare alternatives when the visual identity is still open; avoid blending incompatible style presets.
- The reference's distinctive material survives extraction, each decision naming its source: the actual elevation recipe (the layers that make a surface read as glass, not a single blur), a multi-stop perceptual colour ramp (not one hex at varied opacity), the explicit display/body/mono choices, one signature interaction. If your `DESIGN.md` could describe any generic dark SaaS, you flattened the reference; go back.
- Before QA, grep the shipped styles: `Inter` where a display face was declared, a lone `backdrop-filter: blur` on "glass", or one brand hex reused everywhere means you regressed to priors. Fix it before declaring done.

## React Dev Tooling (optional)

Use existing React diagnostics when they help answer a relevant question. `react-dev-tooling-skill.md` documents optional tools and development-only checks for an explicit tooling task. Missing tools do not block frontend work. Don't install, wire up, or change CI for them as a side effect of a design task.

## Routing: pick the style skill

First choose the reference that fits the requested deliverable; add a mechanics guide only for a changed concern. Style is optional and does not outrank an existing design or a concrete reference.

1. **Named brand or site.** Find the reference in `_INDEX.md`; use the relevant tokens, density, or component anatomy as inspiration. Keep the project's own content, semantics, and authorized assets. A site explicitly supplied to match routes through the reference-fidelity workflow above.
2. **Product or operational UI.** Use existing primitives and `layout-skill.md` where structure changes. Prefer dependable navigation, usable density, readable data, keyboard/pointer/touch access as appropriate, and useful loading, empty, and error states. `taste-skill.md` may supply general craft advice, not its landing composition, asset, motion, or install directives. Expressive work may instead benefit from a style reference:

   | The brief says | Load |
   |---|---|
   | "minimal", "clean", "Notion-like", "Linear-like", "editorial", "boring is good" | `minimalist-skill.md` |
   | "brutalist", "raw", "Swiss", "experimental", "industrial", "anti-design", "unstyled" | `brutalist-skill.md` |
   | "premium", "luxury", "calm", "elegant", "spa", "boutique", "glossy", "glassy", "liquid glass", "startup-grade", "make it beautiful" | `soft-skill.md` + a high-craft Layer B (`supabase` / `linear.app` / `vercel` / `stripe`) |
   | "Awwwards-level", "wow factor", "cinematic" | `gpt-tasteskill.md` for expressive composition; `ambience-skill.md` only if the effect itself is in scope |
3. **Requested redesign of existing UI.** `redesign-skill.md` offers an audit-first method. Limit changes to the requested surface and compare the same before/after cases. A localized fix is not a redesign; never route greenfield here.
4. **Image-first, on request** ("generate the design first then code it", "show me what it could look like"). `image-to-code-skill.md` plus `imagegen-frontend-web.md` or `imagegen-frontend-mobile.md`; the chosen draft is the reference-fidelity contract.
5. **Image only, no code** ("generate a mockup image", "brand kit board", "moodboard"). Only the imagegen file: `imagegen-frontend-web.md` (website mockup), `imagegen-frontend-mobile.md` (app screens), `imagegen-brandkit.md` (logo + colours + typography + mockups). No code-generation skill, or the agent writes components.
6. **Stitch or a `DESIGN.md` export** ("Google Stitch", "give me the design as a doc"). Add `stitch-skill.md`; `stitch-design-example.md` shows a finished export.
7. **Incomplete implementation.** Check the requested behavior and missing states directly. `output-skill.md` is a reference for spotting omissions, not a reporting protocol.
8. **Layout or structure.** Use `layout-skill.md` to decide scroll ownership, sizing constraints, and reflow. `stylegallery.md` provides a pattern vocabulary and a local `Layout:` note format; its remote catalog is optional.
9. **Interaction changes.** `interaction-skill.md` covers feedback, states, interruption, and reduced motion. Consult a catalog only if the project's existing interaction patterns don't settle the question.
10. **Ambience, when the effect is in scope.** `ambience-skill.md` covers background, text, scroll, and surface effects with accessibility and performance checks. A premium brief alone does not require animation.

### Stacking

- At most ONE Layer A style skill at a time: `taste-skill`, `gpt-tasteskill`, `minimalist`, `brutalist`, and `soft` are alternatives with opposing spacing and typography philosophies. `redesign-skill.md` replaces the style skill when the task is auditing, not building.
- `output`, `stitch`, `layout`, `interaction`, and `ambience` stack on any style skill: discipline, format, or mechanics, never visual direction, so they also stack with each other.
- Layer B is orthogonal to Layer A: any brand with any style skill. Layer B supplies the tokens; Layer A drives the execution.
- Pair `image-to-code-skill.md` with an imagegen reference only for requested image-first work. An existing image is already a reference.

## Implementation and visual QA

Adapt examples to the installed dependencies and styling conventions without introducing type suppressions. Reuse existing tokens and shared components. Document a new reusable pattern only when maintaining the design system is in scope.

Use the `visual-qa` scope chosen for the task. Inspect the affected render, including hierarchy, content and scroll behavior where relevant. Compare matching captures for precise reference work. The optional draft guard can point to issues; the rendered result and brief decide whether a change is needed.

For expressive work, compare the treatment with the agreed direction: correct a mismatch in hierarchy, typography, material, imagery, or motion only where that dimension is part of the brief. For product work, verify the task and cases the UI needs to handle. Report missing evidence rather than inventing details or expanding scope to hit a reference checklist.
