---
name: ulw-plan
description: "Write one decision-complete work plan before coding. Use on an explicit ulw-plan invocation or a request for a plan before implementation, not on a bare ulw run."
argument-hint: "<planning-request>"
metadata:
  short-description: Ground and write an executable work plan without implementing it
---

# ulw-plan

If delegated research or plan review, return the assigned evidence or verdict to the caller. The main agent owns the plan, user decisions and review dispatch described below.

Produce one executable `.omo/plans/<slug>.md` for the agreed outcome. The request to write a plan is enough to write it. Wait only on a material decision or approval the user reserved, not on a routine second confirmation. Plan approval is not implementation authority. Do not implement, directly or by delegation, or use planning to authorize side effects such as spending, destructive changes, or publishing.

1. Read [full workflow](references/full-workflow.md). Resume any existing draft for this work, then ground the request in the affected users, current behavior, and gaps to the desired outcome. Keep unrelated improvements out of scope.
2. Choose [clear intent](references/intent-clear.md) when the outcome is clear, or [unclear intent](references/intent-unclear.md) when it isn't. Scaffold a draft if needed. Research facts, choose and disclose defensible reversible defaults, and ask only about decisions the user owns. Use [stance calibration](references/stance-calibration.md) when asking.
3. Scaffold or resume the plan, fill the executable task rows and verification criteria, and check them. Use the shared review policy: a plan review is optional unless requested or risk warrants it.
4. Hand off the plan path, what it delivers, key assumptions, and how execution will prove it. Report review status and anything still blocked. Give useful updates when findings change the approach or work is blocked; no fixed announcement or report format.

If `/ulw-execute` called this skill because no plan was selectable, write the bootstrap plan to the same contract. Return it to the calling workflow; only that workflow may proceed under the user's original execution request.
