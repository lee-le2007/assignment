# Code Quality — checkable standards

Applies to every source edit. Skip list: typo-only, comment-only, whitespace, non-executable config/docs.

## Correctness
- **CQ1** Handle empty / null / error paths before the happy path. No `!` assertions that silence the compiler. Exhaustive switches. No empty `catch {}`.
- **CQ1b Changed guards.** When an early return, predicate, disabled flag or loading guard changes, compare the reachable states before/after (empty, null, zero, NaN), trace success/failure/cancel/retry, and follow the action through UI, keyboard, handler and write boundary.
- **CQ2** Async: await every promise; `Promise.all` for independent work; never `async` inside `forEach`.
- **CQ3** Validate at boundaries: API payloads and database reads are untrusted and may be missing.

## Design
- **CQ4** KISS/YAGNI — no abstraction for a single use.
- **CQ5** DRY by the rule of three; don't merge incidentally-similar blocks behind a flag.
- **CQ6** Single responsibility; other SOLID principles only for a named reason (a real seam, a second implementation).
- **CQ7** Size is a signal — extract a well-named unit when a function does several jobs.

## Style
- **CQ8** Match the surrounding code.
- **CQ9** No commented-out code, dead branches, unused imports or debug logging.
- **CQ10** Names state intent (`isActive`, `buildExportFilename`).

## Comments
- Add a comment only when the *why* is not obvious. One line. No ticket keys in inline comments.
- Never write chat artifacts into code (`[Image #1]`, "as shown above", references to the conversation or to an assistant).

## Blast radius
- **CQ11** Surgical diff.
- **CQ12** Before changing shared code or a stored field: find callers *and* every writer of that field (UI, API, jobs, migrations, other services). Mark unsearched paths **unverified**.
- **CQ13** Security: authorise every protected action, parameterise queries, encode output for its context, review every new dependency.

## Side-effect ledger (one line each, for the dimensions that bind)
1 callers & contracts · 2 stored data · 3 timing & concurrency · 4 cost & load · 5 observability ·
6 security & permissions · 7 user-visible behaviour · 8 rollback & compatibility · 9 tests & tooling ·
10 build & deploy contract (new env var/secret/dependency must exist in **every** environment before the code lands).

## Self-review
Before claiming done, name which CQ checks you applied.
