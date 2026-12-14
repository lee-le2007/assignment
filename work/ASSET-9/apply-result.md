# ASSET-9 — Apply result (local)

## Checks
| Check | Command | Result |
|---|---|---|
| Typecheck | `npm run typecheck` | exit 0 |
| Lint | `npm run lint` | no findings (one `react-hooks/incompatible-library` warning suppressed with its reason: the React Compiler is not enabled) |
| Unit | `npm test` | 190 passed, 1 skipped |
| E2E | `npm run e2e` | 14 passed |
| Audit | `npm audit --omit=dev` | 0 vulnerabilities |

## Seen red (E3)
| Mutation | Result |
|---|---|
| Before the change (old `AssetTable`) | TC-01 red: 5,000 rows rendered; TC-03 red: no search box |
| `VIRTUALIZE_ABOVE = Infinity` + search text always empty | both new tests red (5,000 rows; row not found). Restored: green |

## Measured (production build, 20,000-row synthetic CSV, Chromium)
| | Before | After |
|---|---|---|
| Filter switch | ~1,225 ms | ~5 ms |
| Elements in page | ~320,000 | < 1,000 (669 while scrolled) |
| JS heap | ~295 MB | ~80 MB |
| Longest blocking task | ~824 ms | ~284 ms |
| Scroll to bottom | — | last row (row 20,000) shown |
No console errors.

## Rollback
Revert the commit; redeploy the previous commit through the normal deploy steps.
