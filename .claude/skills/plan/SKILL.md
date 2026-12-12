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
- **Writer census** if a stored field's meaning/format changes
- **Environment mapping:** every path/id marked `STABLE` (same in all envs) or `ENV_SPECIFIC` (with the lookup query to resolve it per env). Use `{ENV}` placeholders so one spec deploys anywhere.
- **Execution:** code changes (files, functions) and/or data writes (store, path, before, after)
- **Dry run:** read-only queries to confirm current state before writing
- **Rollout order:** what lands first (secret/config/migration/code) and what happens if only half lands
- **Rollback:** session rollback and/or revert commit
- **Known adjacent — not in scope:** `file:line — what — why out of scope`

## Step 3 — validation.md
Dispatch `qa-reviewer` (design mode) with the acceptance criteria. For each requirement: test case, **layer**
(build/unit/service/e2e/manual + reason if manual), expected result. Include happy path, edge cases, regression.
Declare test debt.

## Step 4 — Checker
Dispatch `checker` with spec, validation and the Quality Bar inline.

## Quality Bar
- Q1 Every acceptance criterion maps to ≥1 test case.
- Q2 Every path is STABLE or ENV_SPECIFIC with a lookup.
- Q3 Rollback is executable as written.
- Q4 Rollout order and half-landed state are stated.
- Q5 No step links to a local file — content is inline.

## Next step
Human review of spec → `/apply <KEY> dev`
