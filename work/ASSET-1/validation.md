# Validation: ASSET-1

Repo commands: `npm ci` · `npm run build` · `npm run lint` · `npm test` (Vitest).

| Req | Case | Layer | Expected |
|---|---|---|---|
| AC1 | `.xlsx` and `.csv` both read to string grids | unit (`read-workbook`) | Sheet names and cell text preserved |
| AC1/AC5 | `.pdf` / empty / corrupt / title-only file | unit (`read-workbook`, `processFile`) | Typed error or sheet issue with a user message; no throw escapes |
| AC2 | Header on row 4 after title + blank rows | unit (`locate-table`) on sample 1 `Assets` | header index 3 |
| AC2 | Second sheet with note row, header on row 3 | unit on `Sheet1 (2)` | header index 2; 4 data rows |
| AC2 | Synonym headers map correctly | unit (`map-columns`) | Make→manufacturer, S/N→serial, Memory→ram, HDD/SSD→storage, Display→screen |
| AC2 | Unseen layout (`fixtures/unseen_layout.csv`): shuffled order, typo + unit in header (`Memroy (MB)`), `Asset ID` beside `Service Tag`, section rows, repeated header, total row, leading-zero serial, duplicate serial | unit | 9 columns mapped to the right role with confidence ≥ 0.5; 7 assets; 4 rows skipped with reasons |
| AC2 | Headerless table | unit (`map-columns` content-only) | serial/ram/storage columns found by content |
| AC2 | `TOTAL` and blank footer rows skipped | unit (`extract`) on sample 1 | exactly 15 assets from `Assets` |
| AC3 | Combined `CPU / RAM / Disk` | unit (`parse-specs`) | `i5-8365U`, 8 GB, 256 GB |
| AC3 | Free-text description with mixed separators (`-`, `/`, `,`, `\|`) | unit on all 16 CSV rows | manufacturer + model + CPU + RAM + storage + screen where present |
| AC3 | Normalisation | unit (`normalise`) | `8gb`→8, `32768 MB`→32, `16 gig`→16; `2x 1TB SSD`→2000 GB SSD; `4 x 1.92TB`→7680 GB; `14"`/`14 inch`/`14.2in`→14/14/14.2; `N/A`/`-`→null |
| AC3 | Type inference | unit (`classify`) | `Notebook`→laptop, `Rack Server`→server, `Mini PC`→desktop, `Dell Latitude 7400 laptop`→laptop, `OptiPlex` (no type col)→desktop |
| Bonus | Non-computers flagged | unit on CSV | monitor, keyboard → `isComputer=false`; NAS → storage, flagged |
| Bonus | Duplicate serial warning | unit (`quality`) | two rows sharing a serial → warning on both |
| Bonus | Mapping override re-extracts | unit (`extract` with forced mapping) | the changed column's field changes in the output |
| Bonus | Export | unit (`export`) | CSV header + one row per asset; JSON round-trips |
| AC4/AC5 | Upload → review → fix mapping → export; bad file shows an error | e2e (`e2e/upload-flow.e2e.ts`, Playwright on the static build) | 42 rows from the 3 samples; remap and revert; unmappable file fixed by hand; 3 distinct error messages while earlier results stay; remove; CSV export |
| D1 | Uploaded file never leaves the browser | e2e | no request other than same-origin GET during an upload |
| AC4 | Drag & drop itself, layout | manual (reason: visual surface; the e2e tests use the file input) | screenshots in the demo |
| build | Clean install compiles | build | `npm ci && npm run build` exit 0 |

## Test debt
- Paid: the upload flow now has a Playwright suite (`npm run e2e`). Still manual: drag & drop and layout.

## Executed results (apply, local)
| Check | Command | Result |
|---|---|---|
| Typecheck | `npx next typegen && npx tsc --noEmit` | exit 0 |
| Lint | `npm run lint` | no findings |
| Unit | `npm test` | 83 passed (6 files) |
| Build | `npm run build` | compiled, `/` prerendered static |
| Manual UI (stale uploads) | `npm start`, browser, `arrayBuffer` delayed 2 s on the older copy | same name dropped twice: newer result shown, late older one ignored, no stale "Reading…"; Remove during an in-flight upload: card stays gone, result never reappears |
| Manual UI (after diff-gate fixes) | `npm start`, browser | all 3 samples: 42 rows, 38 computers, 3 non-computers, 1 unclear; `odd.csv` (Thing/Who/Where) opens its mapping editor with "no assets recognised"; mapping Thing → Model yields 1 asset with type-unknown and missing-serial warnings |
| Manual UI (first pass) | `npm start`, browser | 3 samples load (35 + 7 assets); mapping override "Serial No. → Ignore" adds 15 missing-serial warnings and reverting restores them; dropping `report.pdf` / corrupt `broken.xlsx` / title-only `notes.csv` shows three distinct messages while earlier results stay |

### Seen red (E3)
| Mutation | Expected to catch | Result |
|---|---|---|
| Allow digits in header cells (`locate-table.ts`) | "does not take data rows mentioning field words as headers" | **First run: survived** — the test passed through the headerless fallback. Test strengthened (third data row without field words); re-run: red. Restored: green |
| Old storage-keyword rule (`parse-specs.ts`) | "keeps RAM when the next token is a labelled disk" | red. Restored: green |
| CSV read with `raw: false` (`read-workbook.ts`) | leading-zero serial / date tests | **Survived — not observable.** SheetJS keeps the typed text in `w` and `cellText` reads `w`, so output is identical today. Kept as a defensive setting; recorded as *unverifiable by test* (E1), not as a pass |

| Ignore header unit (QA reviewer M2) | "converts RAM from MB using the header unit" | **Survived** (bare-number MB guess gave the same 32 GB). Test now asserts the value is above the review threshold; re-run: red. Restored: green |
| Drop the type-unknown warning (QA reviewer M7) | NAS "left for review" | **Survived** (only `isComputer` asserted). Test now asserts the warning; re-run: red. Restored: green |

QA reviewer (verify mode) also re-ran M1 (empty guard), M3 (TOTAL skip), M4 (override), M5 (duplicate serial), M6 (not-a-computer): all red. Gaps it found and that are now covered: `processFile` never throws on a corrupt file, title-only sheet reported as "no table", "Rack Server" → server.

| Fuzzy header scoring in table detection (diff gate #1) | 5,000-row timing test | first version **survived** (repeated values let the cache hide the cost); test data made distinct; re-run: red (3.9 s > 1.5 s). Restored: green |
| Content guess allowed to beat a named header | wide-export test | red. Restored: green |
| GPU memory counted | graphics-memory test | red. Restored: green |
| Thousands branch in `cellText` removed | xlsx `#,##0` test | **survived**: `toNumber` already handles it → branch removed as duplicate. Removing the `toNumber` grouping instead: 2 red. Restored: green |

| Upload tracker: `finish` always true (old behaviour) | `upload-requests.test.ts` | 4 red. Restored: green |
| Upload tracker: `cancel` does nothing | `upload-requests.test.ts` | 2 red. Restored: green |

### E2E (Playwright 1.65.1, Chromium, static build)
| Check | Command | Result |
|---|---|---|
| Suite | `npm run e2e` | 7 passed |
| Seen red | app code mutated, rebuilt, suite re-run | remap ignored → 2 red (mapping, unmappable file); remove keeps result → 1 red; new upload replaces all → 3 red; file POSTed to a server → 1 red (D1); CSV export drops a row → 1 red. Restored: 7 green |

Not run: `npm ci` on a clean tree (the dependency set was installed with `npm install`; `package-lock.json` is in the tree).
