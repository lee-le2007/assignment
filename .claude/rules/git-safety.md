# Git Safety

- **G1** Never push to a base branch (`main`, `master`, `develop`, release branches). Only via PR.
- **G2** Never run `--force`, `--force-with-lease`, `--no-verify`, `reset --hard`, `clean -f`. If one seems needed, stop and explain; the human runs it.
- **G3** Never amend or rebase commits any remote already contains.
- **G4** Never delete branches.
- **G5** Never change git config or hooks.
- **G6** Refuse state-changing operations in detached HEAD, mid-rebase/merge/cherry-pick/bisect, or with unresolved conflicts.
- **G7** Refuse to push build output, OS files, editor temp files or logs.
- **G8** Scan added lines for secret patterns (cloud keys, PATs, JWTs, private keys, `password = "..."`) before commit and push. Report only file:line.
- **G9** On any git error: stop, redact, report. No retries with flags removed.
- **G10** Stage explicit paths only — never `git add .` / `-A`.
- **G11** One-line conventional-commit subject; a body only when the human asks.

## Local overrides
Pre-existing dirty files that exist only to run locally (env files, lockfiles tweaked for a local toolchain)
are not part of the task: never stage, revert or report them as findings. When unsure, ask.
