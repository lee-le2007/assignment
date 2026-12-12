# Spec: ASSET-1 — Spreadsheet asset extractor

# Round 2 (2026-12-12): G1, G2, G4 from the RCA refresh

Scope chosen by the human: **G1** (UTF-8 CSV without BOM garbled), **G2** (side-by-side table dropped silently) and
**G4** (non-English headers; bare-number columns guessed). Deferred: G3 (headerless free-text column mapped to CPU), G5 (screen next to a resolution), G6 (Excel day-number
dates), G7 (printers and VMs unrecognised), G8 (model loses words before the brand). G9 (hidden sheets, status column) was added to this round after the
human answered Q3 and Q4; the password prompt (Q6) goes to ASSET-5.
Round 1 (the original build) follows below as history.

## R2 Options and decisions
| Gap | Options | Chosen | Why |
|---|---|---|---|
| G1 | A `codepage: 65001` · B decode bytes ourselves, then hand SheetJS a string · C charset-detection library | **B**, with a container-signature check | A breaks Windows Excel CSVs (windows-1252). C is a new dependency. Tech-lead C2: a real workbook renamed `.csv` opens today (verified: `sample_assets_1.xlsx` as `renamed.csv` → 19 assets), so bytes starting with a zip or OLE signature keep the binary path |
| G2 | A split the header row into tables at empty columns · B report columns that were not read · C both | **B** (human's choice) | B meets AC2 and TC-21 ("or the second one reported") with a small change. Tech-lead C3/C4: A can split one table that has a blank spacer column into two half-asset tables, and it needs `TableLocation`, `Asset.id` and `skipReason` changes. Deferred to its own ticket |
| G4a | Fold diacritics + DE/FR vocabulary + French/German units | **Yes**, units tightened | Tech-lead C7: `parseRam`/`parseStorage` also score every column's content, so `to`/`mo` must not match "1 to 3 years" or "36 mo" |
| G4b | Keep the flagged fixed-order guess · stop guessing and ask the user | **Ask the user** (human's choice) | A bare number carries no unit, so RAM 0.7 > storage 0.5 > screen 0.4 regardless of value (E24). Leaving the column unread with an actionable reason is honest. Cost: headerless files with bare-number columns lose RAM/storage until the user picks |

## R2 What changes

### G1: decode text files before SheetJS (`read-workbook.ts`)
- New `decodeText(bytes: Uint8Array): string`:
  1. UTF-8 BOM `EF BB BF` → UTF-8.
  2. `FF FE` → UTF-16LE; `FE FF` → UTF-16BE.
  3. Otherwise `new TextDecoder("utf-8", { fatal: true })`; if it throws, `new TextDecoder("windows-1252")`.

  `TextDecoder` strips the BOM, so the first header stays clean (TC-05).
- New `isBinaryContainer(bytes)`: starts with `50 4B 03 04` (zip: xlsx/xlsm/ods) or `D0 CF 11 E0` (OLE: xls).
- `readWorkbook`: when the extension is `.csv`/`.tsv` **and** the bytes are not a binary container, call
  `XLSX.read(decodeText(bytes), { type: "string", raw: true, cellDates: false })`. Otherwise use today's call unchanged.
- Verified by prototype: the string path keeps `;` and tab delimiters, quoted newlines and `000123`.

### G2: say which columns were not read (`map-columns.ts`, `FilePanel.tsx`)
- `ColumnMapping` gains `unread?: { kind: "role-taken"; role } | { kind: "bare-number" }`: the column holds values that no field takes.
- In `mapColumns`, an unassigned column is flagged only when (1) it has at least one value that is not a placeholder
  (`N/A`, `-`, empty), and (2) its **own header names** a role (header score ≥ 0.85) that another column already
  holds as a real mapping, not as a bare-number reservation. Content-only losers are not flagged: in the wide export,
  dates and the IP column lose only weak content guesses at RAM and would be nonsense flags (census: of the 4 columns
  that lost a role guess, only `Free storage` is header-named). The flagged column gets:
  `unread: { kind: "role-taken", role }` and reason `"<field>" already comes from column <letter> ("<header>"); values here were not read`.
- `FilePanel` counts `unread` columns separately and shows a badge `N column(s) not read — check the mapping`.
  The existing "unused" count leaves them out.
- `columnLetter` moves from `MappingEditor.tsx` to `src/lib/extract/column-letter.ts`, so `mapColumns` can use it.
  `MappingEditor` imports it.
- `overrideMapping` clears `unread` on the column the user sets. When the user frees a role, a column still flagged
  for that role keeps its flag, and its reason becomes `"<field>" is no longer used by another column; map this
  column to read it` (TC-81). A column that loses its role to the user's choice
  keeps today's reason ("moved to another column") with no `unread`: the user did it on purpose.
- Measured with this rule, using today's mapping: the wide export → 1 flag (`Free storage`); the 3 bundled samples
  and `unseen_layout.csv` → 0 flags; `Serial,Serial,Model` → 1 flag.

### G4a: non-English headers and units (`field-dictionary.ts`, `normalise.ts`, `extract.ts`, `vocabulary.ts`)
- `normaliseHeader`: lowercase, then `normalize("NFD")` and strip combining marks (`\p{M}`), and `ß` → `ss`, all
  before the existing ASCII filter. `Écran` → `ecran`, `Gerätetyp` → `geratetyp`, `Numéro de série` → `numero de serie`.
- New synonyms (already normalised):
  - assetType: `typ`, `geratetyp`, `geraetetyp`, `categorie`
  - manufacturer: `hersteller`, `marque`, `fabricant`, `constructeur`
  - model: `modell`, `modele`
  - serial: `seriennummer`, `numero de serie`, `no de serie`
  - cpu: `prozessor`, `processeur`
  - ram: `arbeitsspeicher`, `memoire`, `memoire vive`
  - storage: `festplatte`, `disque`, `disque dur`, `stockage`, `speicherplatz`
  - screen: `bildschirm`, `bildschirmgrosse`, `ecran`, `taille ecran`, `diagonale`

  No bare `speicher`: in German it can mean RAM or storage (tech-lead C9).
- Units, accepted only where they can't be English words:
  - `parseScreen`: `zoll` and `pouce(s)` count as inches (`14,0 Zoll` → 14, confidence 1).
  - `parseRam`: `go` = GB and `mo` = MB, only when the unit ends the value (`8 Go`) or comes right before a memory
    word (`ddr…`, `lpddr…`, `ram`: `8 Go DDR4`).
  - A range `<number> to <number>` (`8 to 16 GB`, `1 to 3 years`) scores 0 in **both** the RAM and the storage content
    tests. `1 To` alone is still a French unit.
  - `parseStorage`: `go` = GB and `to` = TB, only when the unit ends the value or comes right before a media word
    (`256 Go SSD`, `1 To`). No `mo`, because "36 mo" is a warranty, not storage.
  - The free-text parser (`parse-specs.ts`) is not changed.
- `classifyTypeCell`: a whole type cell, folded the same way, is looked up in a small exact-match table in
  `vocabulary.ts`:
  - `portable`, `ordinateur portable`, `pc portable` → laptop
  - `ordinateur fixe`, `pc fixe` → desktop
  - `serveur` → server
  - `tablette` → tablet
  - `ecran`, `bildschirm` → monitor
  - `imprimante`, `drucker` → peripheral
  - `telephone`, `handy` → phone

  These are not free-text type words, so "portable SSD" never becomes a laptop.

### G4b: don't guess bare-number columns (`map-columns.ts`, `normalise.ts`)
- Mapping runs as today. Then any column that **won** `ram`, `storage` or `screen` from content alone (its header
  gave no evidence for that role, or there is no header) and whose filled values are all bare numbers
  (`/^\d+(?:[.,]\d+)?$/`, placeholders such as `N/A` ignored) becomes `ignore` with `unread: { kind: "bare-number" }`
  and the reason `numbers without a unit: choose RAM, storage or screen size`. The role stays reserved, so no
  other column takes it.
- `parseRam` returns null when no unit is written and words follow the number (`36 months`, `36 mois`).
- A recognised header still maps bare numbers as today (`RAM (GB)` = 16, `Screen` = 14, `Memroy (MB)` by fuzzy match).

### G9 (added 2026-12-12 after the human answered Q3 and Q4): hidden sheets and status
Q6 (a password prompt for encrypted files) goes to ASSET-5: the installed SheetJS community build cannot
decrypt modern `.xlsx` (`decrypt_agile` is not defined), so it needs its own investigation.

**Hidden sheets (Q3: read them, with a note and a highlighted badge)** — `read-workbook.ts`, `types.ts`, `FilePanel.tsx`
- `RawSheet` gains `hidden?: boolean`. `readWorkbook` sets it from `workbook.Workbook?.Sheets?.[i]?.Hidden`
  (1 = hidden, 2 = very hidden; both count). Verified: SheetJS returns this flag for `.xlsx` and `.xls`, and nothing
  for `.ods` (named gap). CSV has no sheets to hide.
- Extraction is unchanged: hidden sheets are read like any other.
- `FilePanel` already looks up the table's `RawSheet`. When `sheet.hidden` is true, it shows a highlighted badge
  `hidden sheet` next to the sheet name, with the note "This sheet is hidden in the workbook. Its rows are included;
  check they are still current."

**Status column (Q4: keep it as a field)** — `types.ts`, `field-dictionary.ts`, `export.ts`
- `EXTRA_FIELDS` gains `status`. Its definition is header-only (no content test), so a column of words is never
  guessed as status. Synonyms: `status`, `asset status`, `device status`, `lifecycle`, `lifecycle status`, `statut`,
  `etat`, `zustand`. Not `state`: in address exports it means a region.
- The value is kept as typed in `extras.status`. It does not change type, `isComputer` or any count.
- `export.ts`: `CleanAsset` gains `status`, `toCleanAsset` sets it from `extras.status`, and `CSV_COLUMNS` lists it
  after `notes`. JSON then includes it.
  The formula-injection guard applies as for every text cell.
- Like the other extras, status is not a column in the on-screen asset table. It is in both exports.

**Shared types (G9)**
- `RawSheet` (`types.ts:100`) gains optional `hidden`.
  - Producer: `readWorkbook` sets it on the result of `toRawSheet(name, sheet)` in its `SheetNames.map`, where the
    sheet index is known; this covers both return paths of `toRawSheet` (empty sheet and normal). The test helper
    `sheetOf` leaves it unset.
  - Reader: `FilePanel.tsx` (badge).
  - Pass-through, unaffected (optional field): `process-file.ts` (`remapTable`), `map-columns.ts`, `locate-table.ts`
    (`headerTexts`), `extract.ts`, `map-columns.test.ts`.
- `ExtraField` gains `status`.
  - `FIELD_DEFINITIONS` is a `Record<MappableRole, …>`, so the compiler forces the new entry.
  - `MappingEditor` lists roles from `MAPPABLE_ROLES`, so status appears in the dropdown automatically.
  - `extract.ts` `applyColumn` stores any extra generically.
  - `export.ts` needs the explicit column.

**Side effects (G9)**
- The new synonyms also count in header detection (`locate-table.ts`). That only adds matches for rows that name a
  status column.
- Export CSV gains one column (`status`) before `warnings`. A consumer that reads columns by position would shift. The
  CSV is for people, and its header names every column.

## R2 Decisions after test design (qa-reviewer: WARN, 9 decision cases)
| Case | Question | Decision |
|---|---|---|
| TC-103 | `parseRam("36 months")` → 36 GB, so a `Warranty` column is mapped to RAM today (verified: confidence 0.56, asset RAM 36) | **Fix in G4b.** `parseRam` returns null when no unit is written and text follows the number (`36 months`, `36 mois`). `36 mo` becomes 36 MB and falls under the RAM minimum |
| TC-100 | `8 Go DDR4` | `go`/`mo` also count as a unit when followed by a memory word (`ddr…`, `lpddr…`, `ram`) → 8 GB, confidence 1 |
| TC-112 | Would every all-number column (`Year`, `Qty`, `Price`) be flagged? | **No.** Mapping runs as today. Then a column that *won* `ram`/`storage`/`screen` from content alone, with every filled value a bare number, is turned into `ignore` + bare-number flag. Its role stays reserved, so no other column takes it. That is at most 3 flags per table. Columns that would not have won keep "no field matched" with no flag. Measured today: `Year` wins RAM and `Qty` wins storage (both get the bare-number flag), `Price` loses a content-only guess (no flag) |
| TC-79 | User moves serial to column B; is A (displaced) "not read"? | No flag: the user chose it. Reason stays `"serial" moved to another column` |
| TC-81 | User frees the role that blocked a column | The blocked column stays `ignore` and flagged, with its reason updated to `"<field>" is no longer used by another column; map this column to read it`. This needs the blocking role stored, so the field becomes `unread?: { kind: "role-taken"; role } \| { kind: "bare-number" }` instead of a boolean |
| TC-110 | Placeholders (`N/A`, `-`) in a bare-number column | Ignored, as `contentScore` already does: `16`, `N/A`, `-` counts as all bare |
| TC-113 | Leading-zero digit strings (`00012345`) | Not ram/storage/screen, so the G4b rule does not apply. Serial content scoring is unchanged |
| TC-92 | `N° de série` | Add synonym `n de serie` → serial |
| TC-67, TC-73, TC-74 | Mixed-encoding file; UTF-16 without BOM; UTF-8 text saved as `.xlsx` | **Named gaps, expected result Open**, not fixed this round. A mixed file decodes as windows-1252 as a whole |
| TC-21 limitation | Right-hand columns whose role is *free* (e.g. a right-hand `Hostname` when the left has none) are mapped and attach to the left-hand asset on the same row | Accepted limit of report-only B. The TC-21 input uses the same headers on both sides, as in the ticket. Splitting tables is the real fix (deferred ticket) |

`ColumnMapping` is therefore extended with `unread?: { kind: "role-taken"; role: MappableRole } | { kind: "bare-number" }`
rather than `notRead?: boolean`. Producers and readers are unchanged from the list below. FilePanel's badge counts
entries with `unread` set.

## R2 Why this fixes the root cause
- **G1:** the defect is that raw bytes reach SheetJS with no encoding, so BOM-less UTF-8 is read one byte per character. We now decide the encoding explicitly, BOM first
  and then strict UTF-8, and SheetJS only parses text. The binary-signature check keeps today's behaviour for real
  workbooks.
- **G2:** the defect is that a column with values can be dropped with nothing said. Every such column is now named,
  with the reason, and counted in a visible badge. Splitting the tables is deferred, not denied.
- **G4a:** the defect is ASCII-only normalisation plus English-only vocabulary. Folding happens before the filter,
  and the vocabulary and units now cover the cases in TC-32/33.
- **G4b:** the defect is a content score that ranks fields with no evidence. With no unit and no header there is
  nothing to rank, so the app asks.

## R2 Before → after
| Input | Before | After |
|---|---|---|
| UTF-8 CSV, no BOM, `Jürgen Müller` | `JÃ¼rgen MÃ¼ller` | `Jürgen Müller` |
| windows-1252 CSV with `Müller` | `Müller` | `Müller` (fallback) |
| `sample_assets_1.xlsx` renamed `.csv` | 19 assets | 19 assets |
| Side-by-side tables A–C, F–H | 2 assets, F–H "unused" | 2 assets; G–H `unread` with reason (F `Model` too, since model is taken); badge "3 columns not read" |
| German headers incl. `Bildschirm` = `14,0 Zoll` | 7 of 8 mapped | 8 of 8; screen 14 |
| French headers, `Portable`, `256 Go SSD`, `Écran` = `14` | Disque ignored, type other, `14` → storage 0.42 | all mapped by header; laptop; 256 GB SSD; screen 14 |
| Unknown header `Size` = 14 beside a Serial column (TC-34) | RAM 14 GB at 0.56 (flagged as uncertain) | ignore, `unread`, "numbers without a unit: choose …" |
| Headerless `Dell,SN…,i5-1135G7,16,512` | ram 0.7, storage 0.5 | both `unread`, user chooses |

## R2 Shared types
- `ColumnMapping` (`types.ts:118`) gains optional `unread`.
  - Producers: `mapColumns`, `overrideMapping` (`map-columns.ts`).
  - Readers: `FilePanel.tsx` (badges), `MappingEditor.tsx` (shows `reason`), `extract.ts` (`applyColumn`/`skipReason`
    read only `role`/`columnIndex`/`header`/`confidence`, unaffected), `process-file.ts` `remapTable` (passes through).
  - Test literal at `map-columns.test.ts:136` stays valid because the field is optional.
- No change to `Asset`, `TableLocation` or `SheetIssue`. `RawSheet` and `ExtraField` change for G9 (see G9 above).

## R2 Side-effect ledger
- **1 callers & contracts:**
  - `normaliseHeader`/`headerScore` are also used by `locate-table.ts` for header detection. Folding only adds
    matches to headers with diacritics, and cells with digits never count.
  - `parseRam`/`parseStorage`/`parseScreen` also feed content scoring (`field-dictionary.ts:75,84,93`), so the units
    are tightened (above).
- **4 cost & load:** `decodeText` is one pass over the bytes. The 5,000-row test (TC-14) must still pass in < 1.5 s.
- **6 security & privacy:** decoding stays in the browser. No new dependency, no network (D1).
- **7 user-visible:**
  - New "not read" badge and reasons.
  - Headerless bare-number columns are no longer filled automatically (human-approved).
  - The wide export shows 1 column not read.
- **8 rollback & compatibility:** no stored data. Revert is complete.
- **9 tests:**
  - New unit tests per gap.
  - Every CSV now goes through the new path, so `npm run e2e` must stay green (tech-lead).
- **10 build & deploy:** no env var, no dependency. Static export unchanged.

## R2 Execution
Code only, no data writes:
- `read-workbook.ts`
- `map-columns.ts`
- `field-dictionary.ts`
- `normalise.ts`
- `extract.ts` (`classifyTypeCell`)
- `vocabulary.ts`
- new `column-letter.ts`
- `MappingEditor.tsx`
- `FilePanel.tsx`
- `types.ts` (G9: `RawSheet.hidden`, `status` extra)
- `export.ts` (G9: `status` column)
- tests

## R2 Fixtures
- Synthetic only (D2). Tests build bytes inline: UTF-8 without BOM, UTF-8 with BOM, UTF-16LE/BE, windows-1252, an
  xlsx renamed `.csv`, side-by-side xlsx, DE and FR CSVs, headerless bare numbers.
- G9: a synthetic xlsx with a visible and a hidden sheet (built with SheetJS, `Workbook.Sheets[i].Hidden`), the
  same with Hidden = 2, a synthetic `.ods` with a hidden sheet, and a status CSV (TC-53). The e2e upload for TC-119
  is generated in the spec from the same synthetic data, as the existing e2e builds its files.
- Regression: the 3 bundled samples (TC-01, TC-02, TC-54) and `unseen_layout.csv` must give the same results.

## R2 Rollback
Revert the commit(s) on a branch, merge the revert to `main` through a PR, then deploy that commit dev → uat → prod
with `/deploy` (the deploy script ships `HEAD`, and only `origin/main` for uat/prod). No data to restore.

## R2 Known adjacent — not in scope
- `locate-table.ts:79` — splitting side-by-side tables into two tables (G2 option A). Deferred: it needs a
  shared-role guard and `TableLocation`/`Asset.id`/`skipReason` changes (tech-lead C3/C4).
- `read-workbook.ts:93` — CSV text saved with an `.xlsx` extension, and UTF-16 without a BOM, keep today's decoding.
  Named gaps.
- `parse-specs.ts:61` — French units (`Go`/`To`) in free-text descriptions. Not needed for TC-32/33.
- `field-dictionary.ts:73` — wide export: `OS version` (`10.0.22631`) is mapped to RAM from content alone today.
  Not a bare number, so G4b does not catch it. Same family as G4b; own ticket.
- G3, G5–G8: listed at the top of round 2. G9's password prompt (Q6): ASSET-5.
- Hidden flag for `.ods`: SheetJS does not read it (`xlsx.mjs` only writes `table:display`). Named gap (TC-118).
- A hidden sheet that yields no table (only a sheet issue) gets no badge; the badge is per table.

---

# Round 1 (original build)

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
