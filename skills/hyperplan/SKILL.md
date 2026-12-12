---
name: hyperplan
description: "Write an executable plan after independent adversarial challenge. Use when the user requests hyperplan, cross-critique, or adversarial planning, or when planning needs that level of rigor."
argument-hint: "[planning-request]"
metadata:
  short-description: Independently challenge the approach, then write the plan
---

# Hyperplan

If delegated a challenge, answer only that question with evidence and return it to the caller. The following orchestration is for the main agent.

You lead both the challenge and the planning. Load `ulw-plan` with `skill` and apply its scope, decision, artifact, and review rules. Do not hand planning off to a child or start implementation. Give the user a brief update when the challenge changes the approach or reveals a real decision or blocker.

1. **Frame the stakes.** Ground the user's goal and constraints in source evidence. Identify the assumptions and trade-offs that could materially change the plan. Keep the brief neutral enough for challengers to find an alternative or contradict your reading.
2. **Seek independent analysis.** Use `subagent` for distinct read-only questions, dispatching independent calls together. Choose participants by the risk: `omo/explore` or `omo/librarian` for evidence, `omo/standard` for scope or simplicity, `omo/deep` for integration and regressions, `omo/architect` or `omo/ultrabrain` for difficult design and invariants, `omo/artistry` for a genuinely useful alternate framing. Don't share peers' initial replies. Ask for the claim, decisive evidence or counterexample, and what it would change. No edits, implementation, or permission changes.
3. **Cross-check what matters.** As completion notices arrive, compare findings to each other and the source. Give a challenger a competing claim or your proposed approach and ask them to try to falsify it: identify a concrete contradiction, cheaper alternative, or check that would resolve it. Use the recorded `sessionID` for targeted follow-ups. Revisit disputed claims only while new evidence could change the choice, coverage, or verification. Do not require replies to every argument or use agreement as a proxy for proof. Work on independent planning tasks while children run; wait for their notices, not polling. If independent challenge is unavailable, say so rather than calling a self-check adversarial review.
4. **Decide and write.** Keep defensible conclusions, drop refuted ones, and record remaining uncertainties, their consequences, and any material alternatives rejected. Ask the user directly about decisions the lead cannot make. Record the findings and any pending follow-ups in the draft if the work spans turns. Once decisions are settled, write the executable plan directly through `ulw-plan`. Its separate artifact review is required only if requested or warranted by risk; don't rerun the design challenge as a review panel. Report what the challenge changed, the plan path, and any limit on its readiness.
