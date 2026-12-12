---
name: self-review
description: Use after code is written and tests are green, before opening or updating a PR, and on every review-feedback round. Walks the diff through the team's recurring review-finding classes and emits PR-body blocks.
---

# Self-Review — catch it before the reviewer does

## Step 1 — Real diff
Self-review runs before the commit, so review the working tree, not just commits:
`git diff <base>` (committed + uncommitted) and `git status --short` (untracked new files: read them whole).
Classify each hunk: task change vs. incidental vs. pre-existing local override (exclude the last).

## Step 2 — Walk the finding classes
Classes from this repo's own review history and lessons first, then the generic ones. Every finding seen ≥2 times
becomes a class; drop a class that never fires.

| ID | Class | Question |
|---|---|---|
| RC-1 | Stale async result wins | Can an older upload/parse finish last and overwrite a newer result, clear a loading flag, or revive a removed file? |
| RC-2 | Ambiguity resolved silently | Does an unrecognised value or column become a confident guess instead of low confidence / "needs review"? |
| RC-3 | Shared type changed in one producer only | Do all stages that build `Asset` / `FieldValue` / `ColumnMapping` honour the new shape or invariant? |
| RC-4 | Test that cannot fail | Was it seen red? Does it assert the changed value? |
| RC-5 | Test satisfied by a fallback (L5) | Would the test stay green if the rule under test were removed, because a fallback gives the same answer? |
| RC-6 | Heuristic never run on real files (L6) | Was the pipeline output dumped over every fixture and sample before the assertions were written? |
| RC-7 | File data leaves the browser (D1, D4) | Any new `fetch`, log or storage of file contents? Is the CSV formula-injection guard in `export.ts` intact? |
| RC-8 | Test that never runs | Is the file inside the runner's roots/glob? Did it appear in output? |
| RC-9 | Convention drift | Does it match sibling files (naming, module layout, test style)? |
| RC-10 | Out-of-scope churn | Any line not needed by the ticket? Adjacents declared? |
| RC-11 | Changed guard opens a dead state | Which states became reachable or stranded? |

Each finding: `file:line — mechanism — consequence — fix`.

## Step 3 — Review-feedback rounds
Read every open reviewer finding first. Fix the valid ones; reject invalid ones with a specific reason
(file:line, invariant). Never make a no-op edit to placate a finding.

## Step 4 — Emit PR-body blocks
```
### Async & data safety
### Shared types touched
### Known adjacent — not in scope
- file:line — what — why out of scope — tracked where
### Test debt
```

## Next step
Commit with the blocks above recorded in `work/<KEY>/apply-result.md`. To publish the committed build → `/deploy`.
