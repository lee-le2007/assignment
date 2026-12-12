---
name: investigate
description: Use when investigating a ticket (bug or story) to produce an evidence-based root-cause analysis at work/<KEY>/rca.md. Triggers on a ticket key, "investigate", "root cause", "why does X happen", "RCA".
---

# Investigate (RCA)

## NOT this skill if
- The fix is already planned and approved → `/apply`.
- You only want to know how a feature works with no ticket → answer directly.

Read-only: this skill never writes data or code.

## Step 0 — Starting point
- If `work/<KEY>/rca.md` exists, check its **Currency** (`CURRENT` / `PARTIALLY_STALE` / `OUTDATED`) against live state and refresh only stale sections.
- Otherwise copy `work/_template/rca.md`.

## Step 1 — Ticket context
This repo has no issue-tracker MCP. The ticket is `work/<KEY>/brief.md` (as received) plus whatever the human
pastes in chat: summary, description, acceptance criteria / expected result. No brief → ask for it.
For a bug, the expected result *is* the requirement.

## Step 2 — Live state (local only)
There is no data store or deployed environment (`data-and-env-safety.md`). Live state = running the pipeline
locally on the files the ticket implicates (`fixtures/`, `public/samples/`, or a synthetic repro file), e.g.
through a Vitest case or `npm run dev`. Every evidence row records: `Claim | Store | Path/query | Observed value | Env`,
with Store = the fixture or source file and Env = `local`.

## Step 3 — Code paths
Use ripgrep to find the entry point, the function that produces the symptom, its callers,
and every writer of any field involved. Read the real source.

## Step 4 — Stop rule
One confirming evidence row per claim. Stop at the first confirmed root cause that explains the **whole** symptom.
Adjacent oddities → Open Questions. An honest `UNRESOLVED` beats an endless query loop.

## Step 5 — Write rca.md
Sections: Sources · Executive summary · Problem statement · Acceptance criteria · Steps to reproduce ·
Root cause (symptom ← mechanism ← defect) · Evidence table · Impact (how many records/users/envs) ·
Related issues · Technical analysis (repos, key files, flow) · Proposed direction · Estimate · Open questions.

## Step 6 — Self-check, then checker
Run the Quality Bar yourself, then dispatch the `checker` agent with the draft and the Quality Bar inline.
Max 3 iterations; remaining gaps go into a "Open gaps" note, never silently.

## Quality Bar
- Q1 Every factual claim cites an observed value (or says `not found`).
- Q2 Every data path names its store and environment.
- Q3 Root cause states the full chain symptom ← mechanism ← defect.
- Q4 Impact is quantified.
- Q5 Steps to reproduce are followable by someone else.
- Q6 Every open question records what was already searched.
- Q7 No secrets, no personal data beyond identifiers already in the ticket.

## Red flags
- "Probably" / "likely" on the root-cause line without a falsification attempt.
- Evidence from one environment generalised to all.
- A question for the human whose answer is in the ticket.

## Next step
`/plan <KEY>`
