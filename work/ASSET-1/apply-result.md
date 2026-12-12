# Apply result: ASSET-1 (local)

**Env:** local only. No data store and no data writes.

## What changed
- New Next.js 16 + TypeScript app.
  - Extraction pipeline in `src/lib/extract/`: read → locate → map → parse/normalise → quality → export.
  - UI in `src/components/`: upload, file/sheet report, mapping editor, summary, asset table, export.
- Fixtures:
  - the two provided samples
  - `fixtures/unseen_layout.csv`
  - copies in `public/samples/` for one-click demo
- Dependencies:
  - `xlsx` 0.20.3 from the vendor CDN (the npm copy 0.18.5 has advisories)
  - `vitest`
  - `@types/node` bumped to ^22 to match the Node 22 runtime (vitest peer requirement)

## Verification (commands run, see validation.md for detail)
| Check | Result |
|---|---|
| `npx next typegen && npx tsc --noEmit` | exit 0 |
| `npm run lint` | clean |
| `npm test` | 83 passed, 6 files |
| `npm run build` | compiled, static `/` |
| Mutation checks | 11 mutations. 5 survived on the first try and each was resolved: a test strengthened, or a redundant fix removed. 1 setting (`raw: true` for CSV) is unobservable and recorded as such |
| Manual UI | samples, mapping override, bad files, unmappable table: all behave as specified |

## Gates and reviews
- Knowledge gate: R2 and R3 applied; L2 and L3 applied. New lessons L5 and L6 were added from this work.
- Checker on the RCA: WARN (NAS contradiction, unbacked claims). Fixed.
- Tech-lead, plan gate: WARN, 8 challenges. 7 adopted, 1 partly adopted (spec "Decisions after the tech-lead review").
- Tech-lead, diff gate: WARN, 10 findings. All fixed except one documented cast (spec "Decisions after the diff gate").
- QA, verify: WARN (2 tests could not fail, 5 coverage gaps, 1 drifted row). All fixed.

## Unexpected findings
- Two heuristic bugs appeared only when the pipeline was run on the samples, not when reading the code:
  - data rows were taken as headers
  - "8GB 256GB SSD" was read as two disks

  This is lesson L6.
- Blueprint observation: background-task notifications re-arm the knowledge-gate hook (they arrive as
  `UserPromptSubmit`), so lessons had to be re-read mid-task. The hook's sentinel lifecycle may need to skip
  system notifications.

## Run 2: stale upload results (bugfix, React lens)
- Found by checking the UI against the new React/Next.js coder lens: an older upload of the same file name that
  finished last overwrote the newer result, the first finish cleared "Reading…", and a removed file could reappear.
- Fix: `src/lib/upload-requests.ts` gives each upload a token per file name; only the latest token writes, and Remove
  cancels the name. Wired into `src/components/AssetExtractor.tsx`.
- The coder agent was added to the setup after this session started, so it was not loadable. The change was made by
  the coordinator (apply step 4b) with the same lens. A general-purpose agent was not used as a substitute, because
  it has no tool whitelist.
- Evidence: tsc, lint, 83/83, build. The mutation restoring the old behaviour turns 4 tests red. Both races were
  reproduced in the browser and behave as specified.

## Not done / open
- `npm ci` on a clean tree was not run. Dependencies were installed with `npm install`, and the lockfile is present.
- No e2e test for the browser flow (declared test debt).
- Committed as `e822ae7 feat(ASSET-1): extract computer assets from any spreadsheet layout` and pushed to `origin/main`.

## Rollback
`git revert e822ae7` (already on the remote, so revert rather than reset).
