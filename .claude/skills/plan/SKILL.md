---
name: plan
description: Use after the RCA to produce the fix specification (work/<KEY>/spec.md) and validation plan (validation.md). Triggers on "plan", "spec", "technical approach", "how should we fix".
---

# Plan (spec + validation)

## Prerequisite
`work/<KEY>/rca.md` exists and has no blocking Open Questions. Otherwise → `/investigate`.

## Step 1 — Options (skip for a one-mechanism fix)
List 2–3 candidate approaches with trade-offs (correctness, blast radius, rollback, effort). Pick one and record why
(a mini decision record). Dispatch the `tech-lead` agent to challenge the choice.

## Step 2 — spec.md
- **Summary / What changes / Why this fixes the root cause / Before → after**
- **Side-effect ledger** (the 10 dimensions in `code-quality.md` that bind)
- **Shared types:** if `Asset`, `FieldValue`, `ColumnMapping` or another type shared by pipeline stages changes,
  list every stage and component that produces or reads it
- **Execution:** code changes (files, functions). This app has no data store, so there are no data writes
- **Fixtures:** which samples/fixtures prove the change, and any new synthetic fixture needed (never a real asset register, D2)
- **Build & deploy contract:** new dependency, config or env var? (D3: env vars must be raised first.) Does the change
  still build as a static export?
- **Rollback:** revert commit; if already deployed, redeploy the previous commit (`/deploy`)
- **Known adjacent — not in scope:** `file:line — what — why out of scope`

## Step 3 — validation.md
First read the ticket's `Test cases` subtask: its description and its latest result comment (`ticket-tracking.md`).
Dispatch `qa-reviewer` (design mode) with the acceptance criteria, the spec summary and those existing cases inline
("none" when there is no subtask). For each requirement: test case, **layer** (build/unit/service/e2e/manual + reason
if manual), expected result. Include happy path, edge cases, regression, and the adversarial input classes the agent
checks. Declare test debt.

Group the cases by acceptance criterion. Keep every existing ID; new cases take the next free number, and a case that
no longer applies is marked `Removed`, never renumbered. Cases the agent marks `decision` go to Open questions for
the human.

## Step 4 — Test cases in Jira
The ticket's test cases live in its `Test cases: <topic>` subtask (`ticket-tracking.md`), not in the ticket
description. Find the subtask; if there is none, draft one. Update its description with the cases from
`validation.md` (ID, input, expected — no results). Show the draft, write on the human's go-ahead.
If the ticket description still lists test cases, move them to the subtask and leave a link in their place.

## Step 5 — Checker
Dispatch `checker` with spec, validation and the Quality Bar inline.

## Quality Bar
- Q1 Every acceptance criterion maps to ≥1 test case.
- Q2 Every changed shared type lists its producers and readers.
- Q3 Rollback is executable as written.
- Q4 Each heuristic change names the fixtures it was run against.
- Q5 No step links to a local file — content is inline.
- Q6 Every test case in `validation.md` is in the Jira `Test cases` subtask with the same ID and expectation.

## Next step
Human review of spec → `/apply <KEY> local`
