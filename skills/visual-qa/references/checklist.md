# Inspection checklist

Use the platform and product's actual design conventions. These checks guide inspection, not a requirement to add missing features. For an audit distinguish pass, defect, not applicable and not verified.

- **A. Layout.** Check alignment, grouping, spacing, safe areas, zoom, small windows, clipped content, unexpected horizontal scrolling and overlap. Stress empty, long and unbroken strings. Test fixed elements near the end of scroll.
  - **A12. Scroll ownership.** Compare each changed region with its intended layout and any supplied `Layout:` note. Identify the actual main scroller and intentional nested regions such as code blocks. Check that scrolling one region neither traps navigation nor displaces unrelated controls.
- **B. Hierarchy.** Check that actions have appropriate emphasis, destructive actions are distinguishable and keyboard defaults are safe. Important content should appear in a useful reading order.
  - **B7. Intent.** Compare the visible priorities and primary action with the brief when available. Check for lost controls or content and additions that compete with the intended task.
- **C. Text.** Check font loading, legibility, clipping, descenders, truncation and zoom. Inspect Korean particles and endings, CJK line breaks, punctuation, mixed-script labels and long numbers. Fields need a persistent accessible label, not just placeholder text.
- **D. Targets.** Test hit areas, spacing and touch behavior. Pay particular attention to small icons, adjacent destructive controls, overlays and controls near viewport edges.
- **E. Color.** Check supported themes, focus indicators, transparent assets and contrast against actual backgrounds. Use applicable accessibility criteria (normally 4.5:1 for body text and 3:1 for large text and meaningful UI boundaries). Do not rely on color alone to indicate status.
- **F. Consistency.** Compare with the project's tokens, typography, icons, repeated components, brand assets and platform conventions. Distinguish an established choice from a new inconsistency.
- **G. Motion.** Inspect layout shifts, feedback, interrupted transitions, reduced motion, flashing and responsiveness to input. Check animation only where it exists or the design requires it.
- **H. States.** Exercise relevant loading, populated, empty, error, offline, selected, disabled, hover, pressed and focused states. Look for recovery actions, persistence and accidental data loss on dismissal.
- **I. Accessibility.** Navigate by keyboard, including reverse tab order, dismissal and focus restoration. Check visible focus, semantics, accessible names and state announcements where applicable. A screenshot cannot prove these.
- **J. Platform and content.** Check supported devices, input methods, window behavior and localization. Match required labels, values and annotations to the reference. For a terminal check cell widths and border alignment; for print check repeated headers and page boundaries.
