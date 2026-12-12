# When retrieval fails

- A live source returning the expected content is preferred. HTTP 200 alone proves
  nothing: empty shells, login walls and challenge pages are not successful reads.
- On a denial, rate limit, login, OTP or CAPTCHA, stop trying that route. Use only a
  documented public alternative if it independently provides the requested information.
- Metadata without the body is partial evidence. Say exactly what was available.
- Cite an archive as a copy with its source URL and capture date. Report a third-party
  reader's output as such, and never send it private URLs or browser state.
- A missing dependency is not permission to install or to switch to the user's browser.
  Report unavailable tools and the remaining evidence.
