# Browser fallback boundary

For interactive tasks on accessible pages, use the `omo-browser` skill. It uses an isolated
profile by default and requires explicit permission for access to the user's browser.
Follow its setup guidance. Do not install another browser integration or use one to get around
login, OTP, CAPTCHA or an access denial.

The bundled engine's local template implementation is maintenance context, not an agent
fallback. Do not invoke a template directly, supply a user profile, or act on an unsupported
executor name as though it were a tool available in the current session.
