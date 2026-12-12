---
name: git-master
description: "Use for commits, publishing branches, rewriting history, or tracing a change through Git history. Routine status, diff and log checks during other work do not need this skill."
---

# Git changes and investigation

Keep the user's changes separate from your own. A request to investigate is read-only. A request to commit does not authorize a push, a history rewrite, or a merge. Follow the repository's branch and review policies.

## Committing

Check the current branch, staged and unstaged changes, and untracked paths. Inspect the relevant diffs, not just the file names. If unrelated changes share a file, stage only the intended hunks. Do not unstage someone else's work or silently include it in the commit.

Use recent history to match the project's language, scope and subject style. Group by behavior and revertability: keep a change with its tests, generated artifacts and documentation when they depend on each other. Split independent changes unless the user requested a single commit. Check the staged diff and relevant verification before committing. Report the resulting hashes and any work left out.

## Publishing or rewriting

Confirm the target branch, upstream, divergence and recovery point before changing history. A missing upstream is not evidence of a particular base branch. Keep shared and protected branches intact unless the user specifically authorized the operation. Avoid rewriting a dirty checkout or moving unrelated changes into a stash.

Resolve conflicts against the intent of both changes, not by taking one side wholesale. If a rebase cannot proceed safely, explain the conflict and preserve a recovery path. Recheck the affected behavior after rewriting. If published history must change, get explicit authorization and use a lease against the expected remote revision.

For a PR, report the URL and checks. Upload artifacts only to an authorized destination; keep credentials and unrelated files out of attachments and logs.

## Investigating history

Choose the evidence that answers the question: `git log -S` for a change in occurrence count, `git log -G` for matching diff lines, `git log --follow` for a renamed file, and `git blame` for line provenance. Inspect the candidate patch with `git show` before attributing the change. For a regression with a deterministic predicate, isolate any bisect from the user's working tree. Cite the commit, file and relevant change; distinguish evidence from inference.
