---
name: review-work
description: "Verify completed work on its real surface, then send the final scope and evidence to one independent gate reviewer. Use when the user requests review or the PR workflow requires a gate."
---

# Review completed work

If delegated a check, inspect only the assigned scope and return findings, evidence and gaps to the caller. Do not dispatch a reviewer or claim gate approval. An assigned gate reviewer returns its own verdict under its role contract.

The following workflow is for the main agent only. Use this gate for a requested review or a required PR gate, not for every edit. The main agent owns hands-on QA. One independent reviewer audits the final change and its evidence; do not add a review panel or a separate prior code review.

## Establish the review scope

Recover the original request, clarifications, constraints, and observable success criteria. Identify the exact review target and comparison base: the local changes in scope, the requested commit range, or the PR's base and head. Include relevant staged, unstaged, and untracked files when reviewing local work. Read the scoped diff and the contracts, callers, tests, or history that matter to it.

Keep unrelated dirty work intact and outside the review. Use the current worktree if it faithfully represents the target; otherwise use a suitable isolated checkout without altering the user's work. Do not lock or remove worktrees as part of the default flow. Reviewing is not authorization to fix the product, stage, commit, or publish.

## Verify the final state yourself

Choose scenarios by what the user needs to see and what the change could break. Exercise the intended outcome and the relevant boundary, failure, or adjacent regression paths. For example, use the running page, actual CLI or API entry point, generated output, or the final artifact itself for prose. Use targeted tests as supporting evidence, not in place of a real-surface check when the outcome depends on runtime behavior.

Reuse inspectable evidence if it still represents the final state for that scenario, including relevant inputs and environment. Rerun only affected or unproven checks after a change. For each material check, capture the criterion, exact action, expected and observed result, and a pointer the reviewer can inspect (such as a transcript, screenshot, test output, or file location). Supply evidence inline if the reviewer cannot access it by path.

Distinguish a demonstrated failure from an unavailable or unproven check. If QA already establishes a blocker, report it without launching the gate. If required evidence is unavailable, report what you could not establish rather than marking QA as passed.

## Send the independent gate

After QA passes on the final state, call `subagent` with `agent: "omo/gate-reviewer"` once. Give it a self-contained brief: the original request and clarifications, desired outcome, criteria and constraints, exact target and comparison base, changed paths and scoped diff, and the QA observations and evidence. For a comparison beyond the working tree and index, supply the diff inline or at a readable path. No prior review report or separate work log is required.

Use the completion notification; do not poll or launch a backup reviewer. An empty reply, acknowledgement, or missing usable verdict is not approval. If authorized fixes change the reviewed state, recheck affected scenarios and do not carry the old approval forward.

## Report the result

Follow the main agent's progress policy. Tell the user what is in scope, what QA established or could not establish, and when the gate is sent. Report meaningful findings as they emerge, not routine status.

Lead with the result and cite the evidence. The review passes only when required QA passes and the reviewer returns `APPROVE` for that same state. A demonstrated QA failure or an evidence-backed `REJECT` fails the review. If required evidence or a usable gate verdict is missing and no failure is established, report `INCONCLUSIVE` and say explicitly that the work was not approved. Keep blockers and evidence gaps separate from non-blocking notes; notes alone do not withhold approval.
