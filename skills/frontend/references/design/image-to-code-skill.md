# Translating a design reference into a working page

Use the user's screenshot, mockup or existing design as the source of truth. A generated
approximation cannot recover missing details from an original. If the request is for an
ordinary implementation without a mockup, work from the project's components and the
brief. Image generation is optional and applies only to a requested concept workflow.

## Read the target

Establish the reference viewport, scale, theme, page state and scroll position where
known. Distinguish visible facts from decisions needed for other sizes or interactions.
Inspect the source at full resolution, zooming into unclear regions. A tiny preview is
poor evidence for font weight, thin dividers, icon strokes or text.

| Region | Compare |
| --- | --- |
| Page | Section order, container width, side gutters, alignment lines, column proportions and whitespace between sections. |
| First view | Navigation height, heading line breaks, first visible action, media crop and how much of the next section is visible. |
| Type and copy | Exact readable labels, text measure, display/body contrast, weight, line height, tracking, baselines and script coverage. |
| Controls | Height, padding, corner radius, icon placement, label alignment, borders, elevation and selected or disabled state. |
| Media | Aspect ratio, focal point, fit, overlays, clipping and relationship to neighboring text. |
| Color | Surface and foreground pairs, muted text, meaningful accents, gradient stops and transparent layers. |

Use the actual copy and assets when available. If text is unclear, check the project
source or supplied content. Ask for a better source when a missing detail determines
correctness. Do not invent a testimonial, price or functional label from a blurred image.

## Implement and compare

- Map repeated measurements to existing tokens and components. Preserve deliberate
  exceptions such as an oversized title, a sparse hero or a section spanning the grid.
  Do not turn every grouping into a bordered card or add decorative badges to fill space.
- Implement real headings, text, links, inputs and controls. A screenshot of a button
  is not a button. Preserve keyboard operation, visible focus and accessible names.
- Reserve media space to avoid layout jumps. Use a stable aspect ratio and focal point
  for cropped artwork; preserve the whole frame when the content itself must be readable.
- At widths not shown, infer responsive behavior from the product. Preserve reading
  order, hierarchy and the primary action. Check narrow screens and short laptop
  viewports for clipped headlines, overlapping controls and unreachable content.
- Compare the render under matching conditions after fonts and assets are ready.
  Correct the outer frame and grid before local padding and typography. Check line
  breaks again after font changes. Use `visual-qa` for the affected states, including
  interaction behavior a static image cannot demonstrate. Report unresolved differences.

## Optional: a requested image-first concept

When the user asks for new concept imagery, choose a coherent direction from the brief:
surface palette, display and body type, grid, hero composition and media treatment.
Prefer a legible full section over a dense board of miniature screens. Create a detail
view only when it resolves a specific design choice. Across concepts for the same page,
keep recurring navigation, typography, spacing, icon style and controls consistent.
Use the selected concept as a reference for implementation only if implementation is
also in scope. If image generation is unavailable, report that limitation rather than
presenting a different artifact as the requested image.
