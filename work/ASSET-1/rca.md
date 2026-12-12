# RCA: ASSET-1 — Extract computer assets from spreadsheets of unknown layout

**Currency:** CURRENT · **Env investigated:** local (sample files only) · **Last updated:** 2026-12-12

This ticket is a story, not a bug. The "root cause" section below names the structural reasons
a naive parser fails. Those reasons are the requirements the design has to satisfy.

## Sources investigated
- Challenge brief, as given by the hiring team (copied to `work/ASSET-1/brief.md`).
- Repo state: `git log` shows only `Initial commit from Create Next App`; `src/app` holds only the scaffold page.
- `fixtures/sample_assets_1.xlsx`: 2 sheets, dumped cell by cell.
- `fixtures/sample_assets_2.csv`: read line by line.

## Executive summary
The two samples break every fixed-format assumption a parser could make. Headers are on row 4 in one
sheet and row 3 in the other. Column names are synonyms ("Make", "S/N", "HDD/SSD", "Display"). One sheet
packs CPU, RAM and disk into one cell, and the CSV packs every attribute into a free-text "Item Description".
Units vary ("16GB", "8gb", "32768 MB"). Some rows are non-assets (title, "TOTAL") and some are non-computers
(monitor, keyboard, NAS). The parser therefore has four layers:
1. Locate the table.
2. Map columns using header text and cell content.
3. Parse free text into fields.
4. Normalise the values.

Every field carries a confidence score and keeps its raw value, so a user can review the output and correct it.

## 1. Problem statement
The user uploads an .xlsx or .csv file of any layout. For each asset, the app must produce the asset type,
manufacturer, model, serial, CPU, RAM, storage and screen size whenever the file holds them, and show the
result in a reviewable view. The app will be tested with files the author has never seen.

## 2. Acceptance criteria / expected result
- AC1 Accept .xlsx and .csv (minimum). Reject other types with a clear message.
- AC2 Find the data table whatever the header row, column order or column names. Handle every sheet.
- AC3 Extract the 8 fields per asset when present, including from combined/free-text cells.
- AC4 Show results in a clean, structured view.
- AC5 Degrade gracefully on unreadable, empty or table-less files. Tell the user what happened.
- Bonus (chosen): confidence scores · fix-the-mapping screen · value normalisation · non-computer detection ·
  duplicate and data-quality warnings · fleet summary · CSV/JSON export.

## 3. Steps to reproduce (the difficulty)
Environment: any parser that assumes "row 1 = headers, known names".
1. Load `sample_assets_1.xlsx`, sheet `Assets`. Row 1 is a title, row 2 is "Exported by…", row 3 is empty.
   A naive parser takes the title as the header and reads no fields.
2. Load sheet `Sheet1 (2)`. A naive parser finds no `RAM` column. RAM is inside `CPU / RAM / Disk`.
3. Load `sample_assets_2.csv`. Manufacturer, model, CPU, RAM, storage and screen sit in one column and
   are not recognised.

## 4. Root cause (why fixed parsing fails)
Symptom: fields come out empty or wrong. ← Mechanism: the parser trusts header position, header spelling and
one-value-per-cell. ← Defect: none of those three is invariant across real files (see evidence E1–E9).

## 5. Evidence
| # | Claim | Store | Path / query | Observed value | Env |
|---|---|---|---|---|---|
| E1 | Header is not on row 1 | file | xlsx `Assets` rows 1–4 | R1 `Acme Logistics Pty Ltd - IT Asset Register`, R2 `Exported by: …`, R3 empty, R4 `Device Type, Make, Model Name, S/N, …` | local |
| E2 | Column names are synonyms | file | xlsx `Assets` R4 | `Make`, `Model Name`, `S/N`, `Processor`, `Memory`, `HDD/SSD`, `Display` | local |
| E3 | Non-asset footer rows exist | file | xlsx `Assets` R20–21 | empty row, then `TOTAL … 15` | local |
| E4 | Second sheet has a different layout and combined column | file | xlsx `Sheet1 (2)` R1–4 | note in R1, header on R3: `Serial, Equipment, CPU / RAM / Disk, Screen`; `i5-8365U / 8GB / 256GB` | local |
| E5 | Asset type is mixed into a name | file | xlsx `Sheet1 (2)` | `Dell Latitude 7400 laptop`, `Dell PowerEdge T340 server` | local |
| E6 | Type vocabulary varies | file | xlsx `Assets` col A | `Laptop`, `laptop`, `Notebook`, `Desktop PC`, `Workstation`, `Rack Server`, `Mini PC` | local |
| E7 | Units/format vary | file | xlsx `Assets` cols F–H | `16GB`, `16 GB`, `8gb`, `32768 MB`; `2x 1TB SSD`, `4 x 1.92TB SSD (RAID 5)`; `14"`, `14 inch`, `14.2in`, `14`, `N/A`, `-` | local |
| E8 | Everything in one free-text column, mixed separators | file | csv `Item Description` | `HP EliteBook 850 G7 - i7-10610U / 16GB / 512GB SSD / 15.6in`; `Dell Precision 3660 Tower \| i9-12900K \| 64GB \| 2TB NVMe`; `HPE ProLiant … - 2 x Xeon Silver 4310 - 128 GB - 2 x 960GB SSD` | local |
| E9 | Non-computer and ambiguous rows present | file | csv rows IT-0005, IT-0011, IT-0014 | `Dell P2422H 24in Monitor`, `Logitech MX Keys keyboard` (no serial), `Synology RS1221+ NAS` | local |
| E10 | Dates in two formats | file | csv `Purchased` | `12/03/2021`, `2021-08-19` | local |

## 6. Impact
- 2 sample files with 3 tables and 35 data rows (15 + 4 + 16).
- Inferred from a visual check of each row in E1–E10: every row needs at least one non-trivial step (synonym mapping, combined-field parsing or unit normalisation).
- In the 16 CSV rows: 2 are clearly not computers (monitor, keyboard) and 1 is ambiguous (the NAS, whose own note says "storage server?").
- Unseen test files are expected to add more variation.

## 7. Technical analysis
New repo, nothing existing to reuse. Constraints from the brief:
- TypeScript and Next.js/React.
- Explain any AI use in the README.
- Code quality and UX on failure are both graded.

Flow: file → workbook (all sheets) → per sheet: locate table → map columns → extract per row → normalise →
classify → warnings → review UI (mapping editable) → export.

## 8. Proposed direction
- Deterministic heuristics, running client-side. Reasons:
  - Explainable in a demo.
  - Unit-testable.
  - Needs no API key.
  - File contents never leave the browser.
- Header-text fuzzy matching combined with content profiling. This handles both renamed columns and
  headerless columns.
- A free-text spec parser shared by all combined/description columns.
- An LLM fallback is noted as a future extension, not built (EC2).

## 9. Estimate
About 3 h: parser and tests 1.5 h, UI 1 h, README and verification 0.5 h.

## Open questions
| # | Question | Already searched | Who can answer |
|---|---|---|---|
| Q1 | Should a NAS / storage appliance count as a "server"? | Brief lists "laptops, desktops, servers, and whatever else turns up" | Answered by design: classified `storage`, computer status left *unknown* (neither counted nor dropped), flagged for review. Non-blocking. |
| Q2 | Should the CSV `Cost Centre` / `Purchased` / sheet-1 `Assigned To` / `Location` be kept? | Brief: "anything else useful is a bonus" | Answered: kept as extra fields. Non-blocking. |
