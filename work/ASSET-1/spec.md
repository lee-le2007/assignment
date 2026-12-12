# Spec: ASSET-1 — Spreadsheet asset extractor

## Options considered
| | Approach | Correctness on unseen files | Explainability / testability | Cost & privacy | Verdict |
|---|---|---|---|---|---|
| A | Hard-coded column names per known file | Fails on any new layout | High | Free | Rejected |
| B | Send the sheet to an LLM, ask for JSON | Good recall, can hallucinate values, non-deterministic | Low, needs mocks | API key, per-file cost, uploads data to a third party | Rejected as the core. Kept as a possible fallback (future) |
| C | **Deterministic pipeline: table locator → header and content scoring → free-text spec parser → normalisers, with per-field confidence and a user-editable mapping** | Good on structured files. The mapping screen recovers the misses | High: every decision has a score and a reason | Free, offline, data stays in the browser | **Chosen** |

Reason: C is the one that can be demoed and defended line by line. Its failure mode (a wrong guess) is
visible and fixable in the UI. B's failure mode (a plausible but wrong value) is silent.

## Summary / what changes
A new Next.js 16 + TypeScript app. Parsing runs entirely in the browser.

### Module layout (`src/lib/extract/`, pure functions, no React)
| File | Responsibility |
|---|---|
| `types.ts` | `Asset`, `FieldValue<T>` (`value`, `raw`, `confidence 0..1`, `source`), `ColumnMapping`, `SheetResult` |
| `read-workbook.ts` | `File`/`ArrayBuffer` → `RawSheet[]` (name + string grid) via SheetJS. CSV and XLSX/XLS share one path |
| `locate-table.ts` | Score the first 30 rows for header-likeness (synonym hits, text ratio, fill, the row below being data-like). Returns header row index, or `null` (headerless) |
| `field-dictionary.ts` | Per target field: header synonyms + a content predicate (regex/vocabulary) |
| `map-columns.ts` | Per column: `score = 0.6·header + 0.4·content` (header absent → content only). Greedy one-to-one assignment, highest score first. Columns that hold several specs → `combined`. Below threshold → `ignore` |
| `parse-specs.ts` | Free text → manufacturer, model, CPU, RAM, storage, screen, type hint. Brand dictionary, CPU regexes, size-with-unit tokens |
| `normalise.ts` | RAM → GB, storage → total GB + media + display text, screen → inches, type → enum, manufacturer → canonical name |
| `classify.ts` | Asset type from explicit value → model-family dictionary → keyword. `isComputer` flag |
| `extract.ts` | Orchestrates the above per sheet. Skips blank/total/title rows. Merges column values with parsed values (an explicit column wins, parsed fills gaps). Collects warnings |
| `quality.ts` | Duplicate serials (across sheets and files), missing serial, low confidence, non-computer, unparsed |
| `export.ts` | Clean CSV/JSON of normalised values |

### UI (`src/app/page.tsx` + `src/components/`)
- **Upload:** drag & drop or picker, multiple files. Wrong type, empty file, unreadable file and no-table-found
  each get their own message. One bad file never blocks the others.
- **Review:** fleet summary cards (count by type, by manufacturer, warnings). The asset table shows each field
  with a confidence tint and a tooltip with the raw source value. Filters: computers / non-computers /
  needs review.
- **Fix mapping:** per sheet, each source column → dropdown of target fields, with its confidence and sample
  values. Changing a column re-runs the extraction for that sheet. The header row can also be overridden.
- **Export:** CSV and JSON of the current, corrected result.

## Why this meets the requirement
- AC2 relies on structure-independent signals: the row's header-likeness and the cells' content shape.
- AC3 is covered by the combined-field parser, which every free-text column goes through.
- The confidence scores and the mapping screen cover the cases where a heuristic guesses wrong.

## Decisions after the tech-lead review (plan gate: WARN, 8 challenges)
| # | Challenge | Decision |
|---|---|---|
| 1 | Bare numbers / unit only in the header (`Mem (MB)` = 32768, `Screen` = 14) | Accepted. The normaliser takes a unit hint from the header (`MB`, `GB`, `TB`, `in`). Defaults: RAM → bare ≥ 512 treated as MB, else GB. Range checks: RAM 0.5–4096 GB, screen 7–49 in. Unit-less values get lower confidence |
| 2 | Serial vs Asset Tag vs Service Tag | Accepted. `assetTag` is its own field. `service tag` is a serial synonym. `tag`/`asset` alone never score serial |
| 3 | SheetJS type coercion | Accepted. CSV is read with `raw: true` (all strings). XLSX uses formatted text (`w`). Test: a leading-zero serial survives |
| 4 | RAM vs storage in unlabelled text | Accepted. Rule: a keyword (`RAM`/`memory`/`DDR` vs `SSD`/`HDD`/`NVMe`/`SAS`), a `TB` unit or an `N x` multiplier decides first. Of the remaining unlabelled sizes, the first is RAM and the rest are storage. Unlabelled → confidence 0.7 |
| 5 | Scope vs 2–3 h | Partly accepted. The header-row override is cut. Cross-file duplicates, the fleet summary and JSON export are kept: each is under ~20 lines over data that already exists |
| 6 | Two-row / merged headers | Accepted (light). Merged ranges are filled across. When the row above the header is a sparse group row, `parent child` is joined into the header text |
| 7 | Repeated headers / section rows / several tables | Accepted. Each header-like row starts a new table. A row repeating the header is skipped. A single-cell row inside a table is a section label (skipped, reason shown) |
| 8 | Headerless / transposed | Accepted. Headerless columns use the content score alone (not capped). A key-value layout (field names going down the first column) is detected and shows a specific "layout not supported" message instead of junk |

## Side-effect ledger (dimensions that bind)
- 1 contracts: new code, no external callers.
- 4 cost/load: parsing is O(rows × cols), client-side. Files above ~20k rows may freeze the tab → known adjacent.
- 6 security: the file never leaves the browser. SheetJS is pinned to 0.20.3 from the vendor CDN, because the npm
  registry copy (0.18.5) has known advisories. No `dangerouslySetInnerHTML`, so React escapes all cell text.
- 7 user-visible: every error path has a message (AC5).
- 9 tests: Vitest unit tests on the pure `lib/` layer. Two fixtures from the brief plus one unseen-style fixture
  written here.
- 10 build/deploy: no env vars, no secrets. `npm ci && npm run build` is the whole contract.

## Environment mapping
Not applicable: there is no backend and no data store. Everything is `STABLE`.

## Execution
Code only. No data writes, no sessions.

## Rollout / rollback
Single app, single deploy. Rollback = `git revert` of the offending commit.

## Known adjacent — not in scope
- LLM fallback for low-confidence rows: a designed seam (`parse-specs` result + confidence), not built.
- Web Worker for very large files.
- `.ods` / `.numbers`: SheetJS reads `.ods`, so it is accepted, but untested.
- Persisting corrected mappings per file "fingerprint" for the next upload.

## Decisions after the diff gate (tech-lead: WARN, 10 findings; QA verify: WARN)
| # | Finding | Decision |
|---|---|---|
| 1 | 5,000 rows → 13 s in table detection (fuzzy scoring per cell) | Fixed: detection uses exact/contains only and caches per cell text |
| 2 | Wide exports (20+ columns) became headerless; IP column taken as serial | Fixed: ≥ 3 exact names qualify regardless of ratio; fallback compares digit counts. Also: a header-named field beats a content-only guess |
| 3 | `#,##0` cells (`16,384`) read as decimals | Fixed in `toNumber` (covers typed text too) |
| 4 | Table with nothing mapped was dropped → no way to fix | Fixed: kept with 0 assets; mapping editor opens with a prompt |
| 5 | Bare `G` read as GB (`5G`) | Fixed: dropped from size tokens |
| 6 | `2 x 8GB`, `DDR4 16GB`, GPU memory | Fixed |
| 7 | "Intel Core i7…" → manufacturer Intel | Fixed: brand searched outside the CPU match; model cut at position 0 |
| 8 | `Storage (in TB)` → "in"; `1920x1080` → 19″ | Fixed |
| 9 | Type word by list order ("dock … laptops" → laptop) | Fixed: earliest match wins |
| 10 | Dead branch, unused exports, casts, invisible NBSP, silent truncation, weak CSV guard | Fixed; truncation now reported. Kept: `Object.keys(...) as MappableRole[]` (standard idiom, keys are the type) |
| QA | M2 / M7 survived; `processFile`, no-table reporting, "Rack Server" untested; validation row drift | Fixed tests (now red under mutation); validation row rewritten to match the fixture |
