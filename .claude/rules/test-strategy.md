# Test Strategy — shift left, executed evidence

## Proving layers
`build` (clean install, compiles, boots) → `unit` → `service` (process started locally, real HTTP) →
`e2e` (tagged UI spec) → `manual` (last resort).

- **T1** Assign the lowest layer that actually fails when the bug is present.
- **T2** Manual only with a written reason (live third-party, rendered document, visual surface).
- **T3** At most two layers per requirement.
- **T4** A bug fix starts with a reproduction test at the lowest layer that reproduces it.

## Executed evidence
- **E1** `pass` requires an execution; judged-by-reading is `unverifiable`.
- **E2** Use the repo's own commands (see CLAUDE.md table).
- **E3** Green proves nothing until seen red: mutate the fix, confirm red, restore.
- **E4** An environment gap is a named gap, never a pass.
- **E5** Never edit a test to make it green.
- **E6** Cite the command and its output, not the word "verified".

## Build & deploy contract
- Prove dependency changes with a clean install (`npm ci`), not a warm tree.
- A new required env var/secret is a deploy-contract change: name every environment that must provide it.
- Module-load-time assertions take the whole service down — keep them minimal and name the missing key.
- Mirror CI by reading the workflow file. A skipped job is not a passing job.

## UI automation
Worth writing only when the outcome is business-observable **and** (regressed before · varies by role/env · re-run every release).
Never retry to green. No hardcoded record IDs another run can mutate.

## Test debt
Warranted-but-unwritten automation is **declared** in `validation.md` and the PR body — never silent.
