---
name: ultrawork
description: "Use when the user requests ultrawork (ulw) and this directive is not already in context. Carry the request through verification on the actual surface. Discussion of the mode is not activation."
---

<ultrawork-mode>

# Ultrawork

Ultrawork raises the standard of proof, not the scope of the request. Deliver the whole requested outcome, including the details needed to make it work in practice. A request for analysis still calls for analysis, not edits. A plan is the deliverable only when the user asked for a plan. Choose the approach that best fits the evidence and the environment.

When starting, briefly identify the mode and explain what you are tackling. Follow the main agent's progress policy for longer work: keep the user informed at meaningful milestones, when the approach changes and when something blocks progress. Explain what changed and what you are doing next without reciting tool calls or an internal checklist. A delegated worker returns its findings to the caller.

## Decide what would prove success

Identify the observable difference the user expects. Look for existing examples, constraints and tests that define it. Resolve routine details from the project. Ask about choices only when they would materially change the result or require authorization. Make reversible progress on independent parts while a decision is open.

For a local change with an established pattern, a focused check through the affected entry point and a useful edge case may settle the question. For a change involving a new contract, permissions, persistent state, concurrency, external integration or a migration, also identify what could go wrong at the boundaries. Check the important failure and recovery paths, not a fixed number of scenarios. Expand the investigation if the evidence changes the risk.

## Organize the work

Keep related decisions together. Use a visible task list when it helps the user follow the work, and keep a single durable record for work likely to cross sessions or compaction. Record the current goal, decisions, outstanding dependencies and evidence needed to resume. `ulw-execute` already has a plan and ledger; use those rather than maintaining a second log. After a context change, resume from the current record and the state of the workspace.

Use specialized skills for the knowledge or tools the task needs. Work directly when one context is enough. Give each worker one outcome, permitted paths, exclusions, dependencies, a stop condition and evidence to return. Parallelize independent work only; serialize changes to shared state, files or dependent contracts. Workers report scope gaps to the lead. The lead checks the actual changes and evidence, resolves gaps and verifies the integrated result.

For delegated implementation, `omo/quick` handles mechanical steps, `omo/standard` routine autonomous work, and `omo/deep` coupled changes or unresolved design decisions. Use `omo/ultrabrain` for exceptionally difficult reasoning. If `omo/standard` returns `ESCALATE: deep`, pass the goal and findings to `omo/deep`. A `subagent` completion notice delivers the result. Use its `sessionID` to continue the same assignment. Silence, an acknowledgement or an unattended process is not proof of completion.

## Verify the outcome

For a bug, capture the failure or another observation that distinguishes its cause. Preserve existing behavior outside the request. Run the relevant project checks and exercise the changed behavior through the interface the user relies on. Keep enough evidence to explain what happened and how to reproduce it:

- For a CLI or data workflow, inspect the actual output, exit status or resulting data. For a service, check the response and relevant state transition, including a failure case when it matters.
- For UI work, use the running interface and inspect the rendered result at affected sizes and states. Compare against the supplied reference or existing design. For terminal layout, use a rendered terminal that preserves color and character widths.
- For a plugin or integration, check what reaches the consuming system. Distinguish a captured request or a test double from a live end-to-end result.
- For documentation and prompts, review the meaning and examples. When code consumes an identifier, schema or template, exercise that contract rather than testing prose.

Reuse a result while its inputs and environment are still valid. If a check fails, determine whether the implementation, the environment or an existing problem prevented success. Change the approach based on that evidence. Repeat only the affected checks unless broader validation is required. Do not weaken checks or infer a pass from missing output.

Use an independent review when explicitly requested, required by the plan or warranted by a high-impact unresolved risk. A completed `review-work` pass can satisfy this gate. Give the reviewer the goal, relevant change and evidence. Address substantiated blockers, then recheck what changed. Stop a review loop that produces no new evidence; report any unresolved criterion and what would settle it.

## Finish

Clean up only resources and temporary changes you own. Preserve user changes, active worktrees and requested evidence. Ultrawork does not authorize staging, committing, publishing, opening issues, merging, destructive actions or changes to the user's environment. Obtain explicit authorization for those operations.

When the requested outcome is proven, deliver it. Include the key checks, evidence locations when useful, and any unverified or blocked part. If a real dependency prevents completion, finish the independent parts and identify the missing decision or resource precisely. Avoid repeating successful work merely to produce a longer report.

</ultrawork-mode>
