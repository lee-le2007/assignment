# Project instructions

@.claude/rules/engineering-conduct.md
@.claude/rules/proportionality.md
@.claude/rules/code-quality.md
@.claude/rules/concurrency-safety.md
@.claude/rules/test-strategy.md
@.claude/rules/data-and-env-safety.md
@.claude/rules/secrets-and-output.md
@.claude/rules/git-safety.md
@.claude/rules/agents-safety.md
@.claude/rules/ticket-tracking.md

## How work flows here

Tickets come from Jira (project `ASSET`). `/investigate` only reads them; `/plan` and `/self-review` write the test
cases and run results to the ticket's `Test cases` subtask, each write shown as a draft and sent on the human's go-ahead.
Each ticket's working files live in `work/<KEY>/`. Skills hand artifacts to each other:

| Step | Skill | Produces |
|---|---|---|
| Investigate | `/investigate <KEY>` | `rca.md` |
| Plan | `/plan <KEY>` | `spec.md`, `validation.md`; test cases in the Jira `Test cases` subtask |
| Apply | `/apply <KEY> local` | code edits, `apply-result.md` |
| Self-review | `/self-review` | review blocks for the commit; test-run results as a comment on the `Test cases` subtask |
| Deploy | `/deploy <dev\|uat\|prod>` | pushed build live, promoted dev → uat → prod (human "go" per env) |

The local artifact is the source of truth. When a later step finds a gap, re-run the earlier skill.

## Gates that always bind

- **Knowledge gate before any code edit** (`/knowledge-gate`): read `knowledge/dev-rules.md` and the matching
  entries of `knowledge/lessons.md` before the first edit of a task. A hook blocks code edits until
  `knowledge/lessons.md` has been read in the current turn.
- **Run the code**: typecheck, lint and the affected tests via the repo's real commands. Reading a diff is not verification.
- **Files stay in the browser** (`data-and-env-safety.md`): nothing a user uploads is sent, logged or stored, except
  the dev-only AI preview the user confirms (D1).

## Repo commands

| What | Command |
|---|---|
| Install (clean) | `npm ci` |
| Build (static export to `out/`) | `npm run build` |
| Lint | `npm run lint` |
| Typecheck | `npm run typecheck` |
| Unit tests | `npm test` |
| Browser tests (build + Playwright) | `npm run e2e` (AI on, as dev) · `npm run e2e:prod` (AI off, as uat/prod) |
| Lambda bundle (AI suggestions) | `npm run build:lambda` |
| Dev server | `npm run dev` |
| Serve the build | `python3 -m http.server 3000 -d out` |
| Deploy | `scripts/deploy.sh <dev\|uat\|prod> [--preflight]` via `/deploy` (`docs/deploy.md`) |

## Commits and PRs

Conventional-commit subject line only, e.g. `fix(ASSET-1): skip merged section rows`. No AI attribution trailers.
