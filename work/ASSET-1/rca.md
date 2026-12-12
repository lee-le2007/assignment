# RCA: ASSET-1 — Extract computer assets from spreadsheets of unknown layout

**Currency:** CURRENT · **Env investigated:** local (HEAD `1d83423`; `src/` identical to tested build `ebdda8a`) ·
**Last updated:** 2026-12-12

This ticket is a story. Part A (sections 3–5, E1–E10) is the original analysis of why a fixed-format parser
fails; it still holds and drove the design that is now built. Part B (section 4b, E11–E22) is new in this
refresh: the gaps the first test run (ASSET-4, build `ebdda8a`) found in that build, each traced to its defect.

## Sources investigated
- **Jira ASSET-1** (site `lethanhhongnhut.atlassian.net`), read 2026-12-12: Task, status To Do, priority High.
  Description holds AC1–AC10 and out-of-scope list. No issue links, no comments.
- **Jira ASSET-4** `Test cases: spreadsheet asset extraction` (subtask): TC-01…TC-61. One result comment
  (12 Dec 2026, build `ebdda8a`): 47 Pass · 6 Fail · 5 Partial · 2 Open · 1 Not run.
- **Local brief** `work/ASSET-1/brief.md`: the challenge text as received. **Differs from Jira:** the brief asks for
  .xlsx/.csv minimum and lists bonus ideas; Jira turns these into AC1–AC10 (adds .xlsm/.xls/.tsv/.ods, encodings,
  multi-table sheets, 11-class classification, 5,000 rows < 1.5 s, 20,000-row cap). **Jira is used.**
- **Previous rca.md** (same date): sections 1–2 and 7 were stale. They said the repo held only the scaffold and
  listed AC1–AC5. Since then `e822ae7` built the app, and `ebdda8a` added e2e tests.
- **Repo:** `git diff --stat ebdda8a HEAD -- src fixtures public` is empty, so ASSET-4's results describe HEAD.
  `npm test` at HEAD: 6 files, 83 passed.
- **Local runs:** crafted inputs were passed through the real `processFile` in a throwaway Vitest file outside the
  repo. Output is cited in E11–E22.
- Sample files: `fixtures/sample_assets_1.xlsx`, `sample_assets_2.csv`, `unseen_layout.csv`.

## Executive summary
The pipeline (read → locate table → map columns → parse/normalise → classify → review) handles the samples
and most unseen layouts: 47 of 61 cases pass. The 14 that do not pass have **8 independent defects (G1–G8) plus one product decision (G9)**.

| Gap | Cases | Defect (one line) |
|---|---|---|
| G1 | TC-07 (+ worsens TC-32/33) | `readWorkbook` lets SheetJS decode BOM-less CSV bytes as a single-byte codepage |
| G2 | TC-21 | `locateTables` splits a sheet into tables by rows only, never by columns |
| G3 | TC-25 | Content-only mapping ties CPU and Description at 1.0; role order makes CPU win |
| G4 | TC-32, TC-33 | `normaliseHeader` deletes non-ASCII letters; dictionary lacks DE/FR words and units (`Zoll`, `Go`) |
| G5 | TC-39 | `parseScreen` only matches a number at the start of the cell |
| G6 | TC-44 | Purchase date is copied as text; no Excel day-number conversion |
| G7 | TC-50, TC-51 | Vocabulary has no printer families (LaserJet) and no VM words |
| G8 | TC-52 | `extractModel` starts the model *after* the brand, dropping words before it |
| G9 | TC-23, TC-53 | Hidden sheets and status columns are not read at all. A product decision is needed (Open) |
| – | TC-34 | Depends on layout: `Size` alone forms no table; beside a Serial column it becomes RAM 14 GB at 0.56 (flagged). Same cause as the bare-number case in G4 |
| – | TC-12 | Not run: no password-protected fixture |

G1 and G2 are the high-priority items. G1 garbles every non-ASCII name with no warning, and the bundled
samples are pure ASCII, so they can't expose it. G2 drops a whole table with no warning, which breaks AC2
("Data is never dropped silently").

## 1. Problem statement
The user uploads a spreadsheet of any layout. For each asset, the app must extract type, manufacturer, model,
serial, CPU, RAM, storage and screen whenever the file holds them, and show them for review. The app must never
return a confident but wrong result: it extracts correctly, or it says what it could not read.

## 2. Acceptance criteria (from Jira ASSET-1, summarised)
- **AC1** Formats .xlsx/.xlsm/.xls/.csv/.tsv/.ods; CSV with `,` or `;`, UTF-8 (± BOM) or UTF-16; wrong extension
  still read; non-ASCII shown exactly.
- **AC2** Table found anywhere. Non-data rows skipped, with a reason. Every sheet processed. Several tables per
  sheet extracted or reported. **Never drop data silently.**
- **AC3** Columns mapped by name (synonyms, typos, units, other languages) and by content. Headerless columns
  mapped from content. Each mapping shows its confidence and reason.
- **AC4** 8 fields extracted from dedicated or combined columns and normalised (GB, total GB + media, inches,
  canonical brand). Serials kept exactly as typed.
- **AC5** Classified into 11 types. Non-computers flagged, not deleted. Rows that can't be classified are
  marked unclear and flagged.
- **AC6** Fleet summary, filters, source cell per value, low-confidence highlight, duplicate/missing-serial warnings.
- **AC7** The user can remap any column, and the table re-extracts at once. A table with nothing recognised
  opens its mapping editor.
- **AC8** A distinct message for each kind of bad file. One bad file never blocks the others. No blank screen.
- **AC9** CSV/JSON export with a formula-injection guard.
- **AC10** No file data leaves the browser. 5,000 rows in < 1.5 s. Sheets truncated at 20,000 rows, with notice.

## 3. Steps to reproduce

### Part A: why a fixed-format parser fails (unchanged)
1. Load `sample_assets_1.xlsx`, sheet `Assets`. Row 1 is a title and the header is on row 4.
2. Load `Sheet1 (2)`. RAM sits inside the `CPU / RAM / Disk` column.
3. Load `sample_assets_2.csv`. Every attribute sits in `Item Description`.

### Part B: today's gaps (HEAD)
**Pre-conditions:** `npm ci`, then `npm run dev`. Upload each file below and read the asset table. Or call
`processFile(name, bytes)` from `src/lib/extract/process-file.ts` in a Vitest case.

| Gap | File to upload | Expected (ticket) | Actual at HEAD |
|---|---|---|---|
| G1 | UTF-8 CSV, no BOM: `Name,Ort,Gerätetyp,Serial` / `Jürgen Müller,Zürich,Laptop,ABC12345` | Text as typed | `GerÃ¤tetyp` header (E11) |
| G2 | xlsx, one sheet: A–C `Model,Serial,RAM` with rows `Latitude 5420,LAP001,16GB` / `Latitude 7400,LAP002,8GB`; D–E empty; F–H `Model,Serial,RAM` with rows `PowerEdge R740,SRV001,128GB` / `ProLiant DL380,SRV002,64GB` | 4 assets, or right table reported | 2 assets; F–H mapped `ignore`; no issue raised (E12) |
| G3 | CSV with no header, 2 rows: `Dell Latitude 5420 i7 16GB 512GB SSD 14in,SN0012345` / `HP EliteBook 840 G8 i5 8GB 256GB SSD 14in,SN0098765` | Parsed as description | Column → `cpu`; whole text in CPU (E13) |
| G4 | DE: `Gerätetyp,Hersteller,Modell,Seriennummer,Prozessor,Arbeitsspeicher,Festplatte,Bildschirm` / `Laptop,Dell,Latitude 5420,ABC12345,i7-1185G7,16 GB,512 GB SSD,"14,0 Zoll"`. FR: `Type,Marque,Modèle,Numéro de série,Processeur,Mémoire,Disque,Écran` / `Portable,HP,EliteBook 840,XYZ98765,i5-1135G7,8 Go,256 Go SSD,<screen>` with `<screen>` = `14"`, `14 pouces` and `14` | All mapped | `Bildschirm`→ignore, `Disque`→ignore, `Portable`→`other`; `Écran` → screen / ignore / **storage** for the three screen values (E14, E15, E23) |
| G5 | Screen column holding `1920x1080 14"` | 14″ | Screen empty (E16) |
| G6 | xlsx, `Purchase Date` = number 44500 (General format) | A date | `"44500"` (E17) |
| G7 | Description column: `HP LaserJet M404`; `VMware VM web01` | Not a computer; VM or flagged | Type empty, `isComputer: null` for both (E18) |
| G8 | Description column: `Chromebook HP 14` | Model `Chromebook 14` | Model `14` (E18) |
| G9 | xlsx with hidden sheet `Old`; CSV with `Status` = Disposed/Stolen | Decision needed | Hidden sheet extracted like any other; Status → ignore, rows counted as active (E19, E20) |

## 4. Root cause

### Part A (unchanged)
Symptom: fields come out empty or wrong. ← Mechanism: a fixed parser trusts header position, header spelling
and one-value-per-cell. ← Defect: none of those three holds across real files (E1–E10).

### 4b. Part B: one chain per gap (all **verified** by execution unless marked)
- **G1** Symptom: `Jürgen` shown as `JÃ¼rgen`. ← Mechanism: the raw bytes reach `XLSX.read(…, { type: "array" })`
  with no `codepage`. With no BOM, SheetJS decodes each byte as one character, so the two UTF-8 bytes of
  `ü` become `Ã¼`. ← Defect: `src/lib/extract/read-workbook.ts:93` passes no encoding for text files.
  Falsified alternatives: the same bytes with a BOM, or with `codepage: 65001`, read correctly (E21).
- **G2** Symptom: the right-hand table's rows vanish with no message. ← Mechanism: both header blocks sit on one row,
  so `isHeaderRow` sees one header and `locateTables` returns one table spanning A–H. `mapColumns` assigns each
  single-valued role once (`map-columns.ts:96`), so the second `Model/Serial/RAM` become `ignore`. Each row then
  yields only its left-hand asset. ← Defect: `locate-table.ts:79–117` never splits a header row at empty-column
  gaps. No issue kind exists for "columns not read".
- **G3** Symptom: the whole description lands in CPU. ← Mechanism: with no header, `contentScore` gives `cpu` 1.0
  (`CPU_HINT` matches `i7` anywhere in the text) and `description` 1.0. The sort at `map-columns.ts:91` is stable and
  `MAPPABLE_ROLES` lists `cpu` before `description`, so `cpu` wins the tie. ← Defect: the CPU content test at
  `field-dictionary.ts:67` does not penalise cells that also hold other spec kinds.
- **G4** Symptom: German and French columns are left unmapped or mapped to the wrong field. ← Mechanism (2 parts):
  (a) `normaliseHeader` (`field-dictionary.ts:143–150`) replaces `[^a-z0-9]` with a space, so `Écran` → `cran` and
  `Mémoire` → `m moire`. Those strings can never match a synonym, even when decoded correctly (E21).
  (b) The dictionary has no `bildschirm`, `disque`, `portable`, `zoll` or `go`. `"256 Go SSD"` fails `parseStorage`,
  and `"14,0 Zoll"` parses at confidence 0.8, so its content score is 0.4, which falls below the 0.35 threshold after the
  unknown-header discount (0.4 × 0.8 = 0.32). ← Defect: header normalisation is ASCII-only, and the
  vocabulary is English-only. Columns that do map (`Hersteller`, `Prozessor`…) map by **content**, not by name.
  So whether `Écran` maps depends on its values (E23): `14"` → screen by content; `14 pouces` → unmapped (the
  ASSET-4 result); a bare `14` → **storage** at 0.4. A bare number carries no unit, so the ranking between fields is
  fixed whatever the value: RAM 0.7 > storage 0.5 > screen 0.4. Storage won here only because `Mémoire` had already
  taken RAM. The value's confidence is 0.42, below the 0.6 review threshold, so it is shown as a **flagged** wrong
  guess ("Double-check: storage"), not a confident one (E24).
- **G5** Symptom: screen empty. ← Mechanism: the regex in `parseScreen` is anchored with `^`
  (`normalise.ts:75`), so `1920x1080 14"` fails on its leading `19` (rejected as a resolution) and nothing later
  in the cell is tried. ← Defect: an anchored match in `parseScreen`.
- **G6** Symptom: `44500` shown. ← Mechanism: `cellText` returns the number's text for General-format numbers
  (`read-workbook.ts:33–36`; whether via the raw-integer branch or `cell.w` was not isolated, and both give `44500`), and `applyColumn`'s default branch copies extras as text (`extract.ts:117–120`).
  ← Defect: no conversion from Excel serial day to date for the `purchaseDate` role.
- **G7** Symptom: printer and VM rows are "unclear". ← Mechanism: the `FAMILIES` and `TYPE_WORDS` tables
  (`vocabulary.ts:46–111`), used by `findFamily` (`:169`) and `findTypeWord` (`:179`), match neither `LaserJet` nor `VM` / `VMware` / `virtual machine`. ← Defect: these
  vocabulary entries are missing.
- **G8** Symptom: model `14`. ← Mechanism: `findBrand` finds `HP` at index 11, and `extractModel` takes text from
  `brand.index + brand.length` onward (`parse-specs.ts:143`), so `Chromebook` (before the brand) is lost.
  ← Defect: the model start ignores text before the brand.
- **G9** No defect chain: hidden-sheet state (`workbook.Workbook.Sheets[i].Hidden`) is never read
  (`grep -rn Hidden src/lib` → none), and `status` is not a field role. ASSET-4 marks both **Open**: the ticket
  doesn't say whether hidden sheets or disposed devices count.

## 5. Evidence
| # | Claim | Store | Path / query | Observed value | Env |
|---|---|---|---|---|---|
| E1 | Header is not on row 1 | fixture | `sample_assets_1.xlsx` `Assets` R1–4 | R1 title, R2 `Exported by: …`, R3 empty, R4 `Device Type, Make, Model Name, S/N, …` | local |
| E2 | Column names are synonyms | fixture | same, R4 | `Make`, `Model Name`, `S/N`, `Processor`, `Memory`, `HDD/SSD`, `Display` | local |
| E3 | Non-asset footer rows | fixture | same, R20–21 | empty row, then `TOTAL … 15` | local |
| E4 | Second sheet: different layout, combined column | fixture | `Sheet1 (2)` R1–4 | header on R3: `Serial, Equipment, CPU / RAM / Disk, Screen`; `i5-8365U / 8GB / 256GB` | local |
| E5 | Type mixed into name | fixture | `Sheet1 (2)` | `Dell Latitude 7400 laptop` | local |
| E6 | Type vocabulary varies | fixture | `Assets` col A | `Laptop`, `Notebook`, `Desktop PC`, `Workstation`, `Rack Server`, `Mini PC` | local |
| E7 | Units vary | fixture | `Assets` cols F–H | `16GB`, `8gb`, `32768 MB`; `2x 1TB SSD`; `14"`, `14 inch`, `14.2in`, `N/A` | local |
| E8 | All fields in one free-text column | fixture | `sample_assets_2.csv` `Item Description` | `HP EliteBook 850 G7 - i7-10610U / 16GB / 512GB SSD / 15.6in` | local |
| E9 | Non-computer rows | fixture | csv IT-0005, IT-0011, IT-0014 | monitor, keyboard, Synology NAS | local |
| E10 | Two date formats | fixture | csv `Purchased` | `12/03/2021`, `2021-08-19` | local |
| E11 | G1: UTF-8 without BOM is garbled | synthetic CSV | `processFile("de.csv", …)` | mapping header `"GerÃ¤tetyp"` | local |
| E12 | G2: right table dropped silently | synthetic xlsx | `processFile("side.xlsx", …)` | 1 table, 2 assets (LAP001, LAP002); mapping `"Model"→ignore, "Serial"→ignore, "RAM"→ignore` for F–H; `issues: []` | local |
| E13 | G3: headerless description → CPU | synthetic CSV | `processFile("free.csv", …)` | mapping `""→cpu, ""→serial`; `cpu: "Dell Latitude 5420 i7 16GB 512GB SSD 14in"`; `contentScore` cpu=1, description=1 | local |
| E14 | G4: German screen column unmapped | synthetic CSV | `processFile("de2.csv", …)` | `"Bildschirm"→ignore`; other 7 mapped | local |
| E15 | G4: French storage/type fail | synthetic CSV | `processFile("fr.csv", …)` | `"Disque"→ignore`; type `other`, `isComputer: null`; `parseStorage("256 Go SSD")` → `null` | local |
| E16 | G5: screen with resolution | synthetic CSV + unit | `parseScreen('1920x1080 14"')` | `null`; asset has no `screen` | local |
| E17 | G6: Excel day number as text | synthetic xlsx | `processFile("date.xlsx", …)` | `extras.purchaseDate: "44500"` | local |
| E18 | G7/G8: printer, VM, Chromebook | synthetic CSV | `processFile("misc.csv", …)` | LaserJet: no type, `isComputer: null`; VMware: no type, `isComputer: null`; Chromebook: `model: "14"`, type laptop, mfr HP | local |
| E19 | G9: hidden sheet extracted silently | synthetic xlsx (`Old` hidden) | `processFile("hidden.xlsx", …)` | 2 tables (`Visible`, `Old`), `issues: []` | local |
| E20 | G9: status ignored | synthetic CSV | `processFile("status.csv", …)` | `"Status"→ignore`; both Disposed/Stolen rows `isComputer: true` | local |
| E21 | G1 cause isolated; G4(a) independent of G1 | SheetJS + source | `XLSX.read` variants; `normaliseHeader` | default `JÃ¼rgen`; `codepage: 65001` → `Jürgen`; with BOM → `Jürgen`; `normaliseHeader("Écran")` → `"cran"`, `("Mémoire")` → `"m moire"`, `("Bildschirm")` scores none | local |
| E22 | Samples can't reveal G1 | fixture | `grep -c $'[\x80-\xff]'` on both CSVs | `0` and `0`; no BOM (`xxd` → `41 73 73`) | local |
| E23 | G4: French screen mapping depends on value | synthetic CSV | `processFile("fr.csv", …)` varying the `Écran` value | `14"` → screen (0.8); `14 pouces` → ignore (0); `14` → storage (0.4, "50% of values look like storage") | local |
| E24 | G4: bare-number guess is flagged, not confident; headerless bare numbers map by fixed ranking | synthetic CSV | `processFile` on the FR file with `14`; headerless `Dell,SN0012345,i5-1135G7,16,512` | storage `confidence: 0.42` (< 0.6 `LOW_CONFIDENCE`, `quality.ts:4`); headerless mapping `ram(0.7), storage(0.5)` | local |

## 6. Impact
- **Bundled samples:** none. TC-54 passes (42 rows, 38 computers). The samples are pure ASCII (E22) and have no
  side-by-side tables, which is why the gaps did not show up in the samples, unit tests or e2e.
- **Test cases:** 14 of 61 not passing. Fail 6 (TC-07, 21, 25, 39, 44, 50), Partial 5 (TC-32, 33, 34, 51, 52),
  Open 2 (TC-23, 53), Not run 1 (TC-12).
- **G1:** every BOM-less UTF-8 CSV with any non-ASCII character. Excel's "CSV UTF-8" export writes a BOM;
  Google Sheets and most scripts do not (inferred, not measured). Text is shown garbled with no warning, which
  breaks AC1. It also degrades header matching for those files.
- **G2:** every sheet laid out as side-by-side tables loses all but the left table, and nothing tells the user
  (AC2 "never drop silently"). This is the only gap that loses data rather than mislabelling it.
- **G4 bare-number case:** a column of bare numbers under an unrecognised header (or no header) is guessed as
  RAM, storage or screen in a fixed order, whatever its values. The guess is flagged for review (confidence 0.42 in
  E24), but it is still a wrong value in the table.
- **G3–G8:** one field is wrong or empty per affected row. Every one is visible in review and correctable by hand: G3 and G4 by remapping the column in the
  mapping editor; G5–G8 only by editing the exported file, because remapping cannot fix a parsed value.
- **Environments:** reproduced `local` only. HEAD's `src/` matches build `ebdda8a`. ASSET-4 says TC-07
  also reproduced on prod. That was not re-checked here.

## 7. Technical analysis
- Repo: Next.js 16 static export, all client-side. Pipeline in `src/lib/extract/`:
  `read-workbook.ts` (bytes → string grids per sheet) → `locate-table.ts` (header rows → table ranges) →
  `map-columns.ts` + `field-dictionary.ts` (header + content scoring, greedy role assignment) →
  `extract.ts` (row → asset, `parse-specs.ts` for free text, `normalise.ts` for units, `vocabulary.ts` for
  brands/families/types) → `quality.ts` (warnings) → UI in `src/components/`.
- Entry point `processFile` (`process-file.ts:11`). Called from `AssetExtractor.tsx` for uploads and for
  `/samples/*` fetches.
- Shared functions the fixes would touch, and their callers:
  - `normaliseHeader` / `headerScore`: used by `locate-table.ts` (header detection) and `map-columns.ts`.
    A change shifts both header detection and mapping, so `locate-table` and `map-columns` tests must re-run.
  - `parseScreen`: used by `field-dictionary.ts` (content score), `extract.ts` (screen column) and
    `parse-specs.ts:134`.
  - `findBrand` / `findFamily` / `findTypeWord`: used by parse-specs, extract and field-dictionary.
- No data store, no network writes, and no other writers of these fields (`data-and-env-safety.md`).

## 8. Proposed direction (for `/plan`, not decided here)
- **G1:** decode text files before SheetJS. Try UTF-8 with `fatal: true` first, then fall back to windows-1252.
  Respect a BOM. Or pass `codepage` after sniffing. One change in `readWorkbook`.
- **G2:** split a header row at runs of ≥ 1 fully empty column into separate tables. Raise a sheet issue whenever
  a column with values in the data area is left `ignore` because its role was taken (so nothing is silent).
- **G3:** in content-only scoring, prefer `description` when a cell holds ≥ 2 spec kinds, or score `cpu` down when
  the cell has other spec tokens.
- **G4:** fold diacritics in `normaliseHeader` (`NFD` + strip combining marks) before the ASCII filter. Add a small
  DE/FR synonym set and the `zoll`/`pouces`/`go`/`to` units. Watch for regressions in header detection.
- **G5:** search the cell, not just its start, skipping resolution tokens.
- **G6:** convert integers in a plausible range (e.g. 20000–60000) to ISO dates for the `purchaseDate` role only.
- **G7/G8:** add vocabulary entries (printer families, `vm`/`virtual machine`/`vmware`). Build the model from the
  text before and after the brand.
- **G9:** needs a product decision before any code (see Open questions).

## 8b. Scope decided for this round (2026-12-12)
The human chose **G1, G2 and G4** for the next plan. G4 includes the bare-number case, where a screen column is
mapped as storage. These are the gaps that garble text, drop data silently or show a wrong (flagged) value.
G3 and G5–G8 are deferred. G9 was first out of scope. After the human answered Q3 and Q4, hidden sheets and the
status column were added to this round. The password prompt (Q6) goes to ASSET-5.

## 9. Estimate
- G1 0.5 h · G2 1.5 h · G3 0.5 h · G4 1 h · G5–G8 1 h together. Each estimate includes unit tests.
- Add 0.5 h for a re-run of ASSET-4 and e2e.
- G9 depends on the decision; recording a note is about 0.5 h.

## Open questions
| # | Question | Already searched | Who can answer |
|---|---|---|---|
| Q1 | Should a NAS count as a "server"? | Brief; AC5 lists `storage` as its own class | **Answered** by AC5: `storage`, computer status unclear, flagged (TC-48 passes). |
| Q2 | Keep Cost Centre / Purchased / Assigned To / Location? | Brief "anything else useful is a bonus" | **Answered:** kept as extras. |
| Q3 | Hidden sheets: include, skip or include with a note? (TC-23) | ASSET-1 AC2 says "every sheet is processed", which is silent on hidden sheets; TC-23 accepts "reported as hidden, or skipped with a note" | **Answered (human, 2026-12-12):** read hidden sheets, and mark them with a note plus a highlighted "hidden" badge in the UI. TC-23 expectation to be updated to this |
| Q4 | Disposed / stolen devices: keep as a field, or exclude from the active count? (TC-53) | AC5/AC6 have no lifecycle status; TC-53 accepts either | **Answered (human, 2026-12-12):** keep status as a field (an extra column on the asset). Not excluded from counts. TC-53 expectation to be updated to this |
| Q5 | Is TC-34 (`Size` = 14 left as Ignore) a pass? | TC-34 expected "Screen, or flagged for the user"; AC7 lets the user map it | **Provisionally answered (human, 2026-12-12):** count TC-34 as passing for now; the human will review it again |
| Q6 | TC-12 has no password-protected fixture | `fixtures/`, `public/samples/`: none; `read-workbook.ts:97` message already names the case | **Answered (human, 2026-12-12):** a password-protected fixture will be provided, and the import UI will ask the user for the password. **Constraint found:** the installed SheetJS 0.20.3 community build cannot decrypt modern encrypted `.xlsx`: `parse_xlsxcfb` calls `decrypt_agile`/`decrypt_std76`, which this build does not define (`grep` finds no definition), so it always throws "File is password-protected" (`node_modules/xlsx/xlsx.mjs:26832`). Only legacy `.xls` has a password path (`:20062`). Supporting `.xlsx` needs ECMA-376 decryption via WebCrypto or a new dependency: a deploy-contract change |
| Q7 | Does TC-07 really reproduce on prod, as ASSET-4 says? | Not re-checked; prod is the same static build | **Closed (human, 2026-12-12):** skipped, not checked |
