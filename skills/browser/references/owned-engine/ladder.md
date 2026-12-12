# Diagnosing ordinary browser controls

1. Read a new `page.snapshot()` and use its ref with `page.locator(ref)`. Never reuse refs
   from an earlier snapshot or embed one in a CSS selector.
2. For an unexpected overlay, inspect the page and report what it blocks. Never dismiss
   a consent or permission prompt without the user's decision.
3. For an authorized canvas interaction on a target you control, use a fresh screenshot
   and confirm the viewport before using coordinates. A layout change makes them stale.
4. If the control is still unavailable, report the evidence rather than retrying blindly.

A login, OTP, CAPTCHA, denial or rate limit is not a control failure to work around.
