# Frames, overlays, dialogs, and human input

`snapshotWithFrames(page)` combines accessible frame trees and reports `missingFrames`.
Read the resulting snapshot before acting on a frame ref. Do not try to defeat a frame or
browser access restriction. Use `describeLayers(page)` to diagnose overlays on owned QA pages.

Do not set a blanket dialog acceptance policy; stop at consent, permissions, payments,
login, OTP or CAPTCHA. Let the user complete any legitimate required action in the authorized
browser. Do not request a secret in chat. Continue only after explicit confirmation and a fresh
read of the authorized state. On denial, cancellation or timeout, report and stop.

For responsive QA on an owned profile, `emulate` can change the viewport and device settings.
Restore the test settings or close the test browser when done.
