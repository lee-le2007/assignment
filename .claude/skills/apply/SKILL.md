---
name: apply
description: Use to execute an approved spec locally — code edits routed to a coder per stack, then verified. Triggers on "apply", "implement".
---

# Apply

## Prerequisites
Approved `work/<KEY>/spec.md`. Target env is always `local`: this project has no data store
(`data-and-env-safety.md`). Publishing the static build is a separate step after the commit (`/deploy`).

## Step 1 — Pre-flight
Dispatch `checker` (read-only): spec readable, target paths exist, git tree in a safe state (no detached HEAD / mid-rebase / conflicts). FAIL → stop.

## Step 2 — Confirm
Show the plan: files to change, coders to dispatch, rollback handle (a git revert). Wait for "go".

## Step 3 — Data path
Not applicable here: no data writes exist in this project.

## Step 4 — Code path (if the spec has code changes)

### 4a. Route each part to a coder
Split the code changes into parts by stack. For each part, pick a coder from `.claude/agents/*-coder.md`
by its **description** (not by file extension alone):

| Part | Coder |
|---|---|
| React / Next.js UI and the TypeScript pipeline in `src/lib` | `nextjs-coder` |
| anything with no matching coder | do it yourself (4b) |

Dispatch one subagent per part with: the part's task, `taskKind` (feature / bugfix / hotfix / review-round),
the spec excerpt for that part (inline), and the files in scope. Parts that touch the same files run one after another.

After each coder returns:
- Parse its JSON report; `BLOCKED` / `NEEDS_CONTEXT` → add context or escalate (agents-safety A5).
- **Verify, don't trust** (A3): read `git diff` for the listed files, re-run its verification commands yourself,
  confirm nothing outside `files_changed` was modified.

### 4b. Doing it yourself (no matching coder)
1. `/knowledge-gate` — dev rules + matching lessons for each distinct change.
2. Reproduction test first (bug) → observe **red**.
3. Implement the smallest change that fully fixes the cause.
4. Run build, lint, affected tests with the repo's own commands → **green**. Mutate the fix → red → restore (E3).

### 4c. Coordinator checks (always yours, whoever wrote the code)
Architecture still matches the spec · writer census for changed stored fields · scope (no churn, adjacents declared) ·
re-check the combined diff against the lessons and CQ1–CQ13.

## Step 5 — Verify
Dispatch `qa-reviewer` (verify mode): run `validation.md` cases at their layers, record pass/fail with command + output.

## Step 6 — Write apply-result.md
Env, what changed, verification results, unexpected findings, rollback instructions. Apply `secrets-and-output.md`.

## Red flags
- "Tests pass" without the command output.
- Accepting a coder's report without reading the diff and re-running its checks.

## Next step
Code change → `/self-review` → commit.
