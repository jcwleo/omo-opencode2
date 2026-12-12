// plan-templates.mjs - the draft and plan skeleton text that scaffold-plan.mjs emits.
//
// Text only: no filesystem access, no path policy (scaffold-plan.mjs owns the write
// boundary). Zero external dependencies so it runs byte-identically under `node` and `bun`.

// The canonical AI-plan section headers, in order. references/full-workflow.md
// documents this exact list; the two must never drift.
export const PLAN_SECTION_HEADERS = [
	"## TL;DR (For humans)",
	"## Scope",
	"## Verification strategy",
	"## Execution strategy",
	"## Todos",
	"## Final verification wave",
	"## Commit strategy",
	"## Success criteria",
];

export const FINAL_VERIFICATION_ITEMS = [
	"F1. Real-surface QA",
	"F2. Integrated scope and ideal-state check",
];

export function buildDraft(slug, intent, { reviewRequired = false } = {}) {
	return `---
slug: ${slug}
status: drafting
intent: ${intent}
review_required: ${reviewRequired}
plan_path: .omo/plans/${slug}.md
pending-action: ${reviewRequired ? "write and review" : "write"} .omo/plans/${slug}.md
---

# Draft: ${slug}

## Affected user and ideal state
<!-- Affected people and downstream systems; how each uses the result today and after. -->
<!-- IS-n | desired behavior within scope | reason -->
<!-- GAP-n | difference from today | evidence and reason | delivering todo(s) -->

## Components (topology ledger)
<!-- Record independent parts if useful. -->

## Open assumptions (announced defaults)
<!-- Assumption | reversible default | rationale. Disclose material defaults in the plan summary. -->

## Findings (cited - path:lines)

## Decisions (with rationale)

## Scope IN

## Scope OUT (Must NOT have)

## Open questions
<!-- Only unresolved decisions that belong to the user. -->

## Approval gate
<!-- Record approval only if the user reserved it. Plan approval does not authorize implementation. -->

## Plan review
<!-- If used: reason, round number, target fingerprint, reviewer sessionID, status/verdict, and blocker changes. -->
`;
}

export function buildPlanSkeleton(slug, intent) {
	const decisionsLine =
		intent === "unclear"
			? "**Assumptions and defaults:** <material defaults and their rationale>"
			: "**Key decisions:** <agreed choices and material assumptions>";
	return `# ${slug} - Work Plan

## TL;DR (For humans)
<!-- Fill last. Describe the work in plain language. -->

**Who this is for and what changes for them:** <affected user and their experience after>

**What you'll get:** <deliverables>

**Why this approach:** <key decisions and why>

**What it will NOT do:** <scope limits>

**Risk:** <main risk and mitigation>
${decisionsLine}

## Scope
### Affected user and ideal state
<!-- Carry over the in-scope IS and GAP rows with their evidence. -->
**Affected user:** <who, and how they use it today and after>

| Row | Statement | Reason or evidence |
| --- | --- | --- |
| IS-1 | <what the user does, sees, or keeps working> | <why it matters> |
| GAP-1 | <how today differs from IS-1> | <current evidence> |

### Must have
### Must NOT have (guardrails, anti-slop, scope boundaries)

## Verification strategy
- Checks: <tests and real-surface QA to prove the goal; prerequisites>
- Evidence: .omo/evidence/${slug}/task-<N>.<ext>

## Execution strategy
### Parallel execution waves
<!-- Group only independent work in parallel. -->

### Dependency matrix
| Todo | Depends on | Blocks | Can parallelize with |
| --- | --- | --- | --- |

## Todos
<!-- Replace the sample with column-zero numbered tasks. Keep direct tests with their change. -->
- [ ] 1. <title>
  What to do / Must NOT do: <...>
  Closes: GAP-<n>
  Parallelization: Wave <N> | Blocked by: <...> | Blocks: <...>
  Recommended task executor category: <category> - <reason>
  References: <src/path:lines>
  Acceptance criteria: <exact command or assertion>
  QA scenarios: <tool, steps, expected results, and evidence for normal and relevant failure behavior>

## Final verification wave
<!-- Tailor these rows to the result. Add an independent implementation review only if needed. -->
- [ ] ${FINAL_VERIFICATION_ITEMS[0]}
  QA: <integrated entry point, steps, expected results, evidence>
- [ ] ${FINAL_VERIFICATION_ITEMS[1]}
  Depends on: F1. Check scope and IS rows against the QA evidence.

## Commit strategy
<!-- Record authorized delivery only. Otherwise leave verified changes local. -->

## Success criteria
<!-- One row per IS row, with a delivering task, proving scenario, and evidence path. -->
| IS | Delivering todo(s) | Proving QA scenario | Evidence |
| --- | --- | --- | --- |
| IS-1 | <N> | <scenario name from todo N> | .omo/evidence/${slug}/task-<N>.<ext> |
`;
}
