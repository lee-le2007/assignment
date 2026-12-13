---
name: self-review
description: Use after code is written and tests are green, before opening or updating a PR, and on every review-feedback round. Walks the diff through the team's recurring review-finding classes and emits PR-body blocks.
---

# Self-Review — catch it before the reviewer does

## Step 1 — Real diff
Self-review runs before the commit, so review the working tree, not just commits:
`git diff <base>` (committed + uncommitted) and `git status --short` (untracked new files: read them whole).
Classify each hunk: task change vs. incidental vs. pre-existing local override (exclude the last).

## Step 2 — Run the tests
`npm run lint`, `npm test`, then `npm run e2e` (builds the static export and runs the Playwright suite in
`e2e/`). If Chromium is missing, run `npx playwright install chromium` first. Record each command and its result.
A red test is a finding, never a reason to skip or edit the test. When the diff changes what the UI shows or
does, a spec in `e2e/` must cover it; if one is warranted but not written, declare it under Test debt.
A test that only runs in the browser was not seen red until the app code was broken and rebuilt.

Then record the run on the ticket's `Test cases` subtask (`ticket-tracking.md`): one new comment with the date,
the build (short SHA), totals, and a row per test case — `ID | Result | Proven by | Note`. A case that no command
or manual check covered in this run is `Not run`, not carried over as `Pass`. Show the draft; post on the human's
go-ahead. Never edit an earlier run's comment.

## Step 3 — Walk the finding classes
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
| RC-8 | Test that never runs | Is the file inside the runner's roots/glob (`*.test.ts` for Vitest, `e2e/*.e2e.ts` for Playwright)? Did it appear in output? |
| RC-9 | Convention drift | Does it match sibling files (naming, module layout, test style)? |
| RC-10 | Out-of-scope churn | Any line not needed by the ticket? Adjacents declared? |
| RC-11 | Changed guard opens a dead state | Which states became reachable or stranded? |

Each finding: `file:line — mechanism — consequence — fix`.

Then dispatch `tech-lead` with the diff (not your conclusions) for an independent read. Verify each of its findings
by running the code before acting on it (`agents-safety.md`, A3).

## Step 4 — Review-feedback rounds
Read every open reviewer finding first. Fix the valid ones; reject invalid ones with a specific reason
(file:line, invariant). Never make a no-op edit to placate a finding.

## Step 5 — Emit PR-body blocks
```
### Async & data safety
### Shared types touched
### Tests run
- command — result (lint, unit, e2e)
- test-case totals from the run comment (Pass / Fail / Partial / Open / Not run)
### Known adjacent — not in scope
- file:line — what — why out of scope — tracked where
### Test debt
```

## Next step
Record the blocks above in `work/<KEY>/apply-result.md`, commit, and paste them into the PR description when the
PR is opened. To publish the committed build → `/deploy`.
