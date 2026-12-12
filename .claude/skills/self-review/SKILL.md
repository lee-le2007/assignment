---
name: self-review
description: Use after code is written and tests are green, before opening or updating a PR, and on every review-feedback round. Walks the diff through the team's recurring review-finding classes and emits PR-body blocks.
---

# Self-Review — catch it before the reviewer does

## Step 1 — Real diff
`git diff <base>...HEAD`. Classify each hunk: task change vs. incidental vs. pre-existing local override (exclude the last).

## Step 2 — Walk the finding classes
Start with these generic classes; **replace/extend them with your own** as review history accumulates
(every finding seen ≥2 times becomes a class).

| ID | Class | Question |
|---|---|---|
| RC-1 | Unguarded read-then-write | Can two workers read before either writes? |
| RC-2 | Ambiguous read resolves destructively | Does "unknown" become create/delete/demote? |
| RC-3 | Stored field changed in one writer only | Do all writers honour the new invariant? |
| RC-4 | Test that cannot fail | Was it seen red? Does it assert the changed value? |
| RC-5 | Test that never runs | Is the file inside the runner's roots/glob? Did it appear in output? |
| RC-6 | Convention drift | Does it match sibling files (naming, DI seam, test style)? |
| RC-7 | Out-of-scope churn | Any line not needed by the ticket? Adjacents declared? |
| RC-8 | Changed guard opens a dead state | Which states became reachable or stranded? |

Each finding: `file:line — mechanism — consequence — fix`.

## Step 3 — Review-feedback rounds
Read every open reviewer finding first. Fix the valid ones; reject invalid ones with a specific reason
(file:line, invariant). Never make a no-op edit to placate a finding.

## Step 4 — Emit PR-body blocks
```
### Concurrency & data safety
### Writer census
### Known adjacent — not in scope
- file:line — what — why out of scope — tracked where
### Test debt
```

## Next step
Commit with the blocks above recorded in `work/<KEY>/apply-result.md`.
