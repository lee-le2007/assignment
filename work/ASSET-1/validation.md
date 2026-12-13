# Validation: ASSET-1

# Round 2 (2026-12-12): G1, G2, G4

Repo commands: `npm ci` · `npm run lint` · `npm test` (Vitest) · `npm run e2e` (build + Playwright).
These cases go to the Jira `Test cases` subtask (ASSET-4) with the same IDs. Status: **new**, **changed** (old → new),
**kept** (regression, expectation unchanged) or **gap** (named, not fixed this round; expected result `Open`).
Fixtures are synthetic bytes or grids built inline (D2), plus the three bundled samples.

## AC1: reading files (G1)
| ID | Status | Input | Expected | Layer |
|---|---|---|---|---|
| TC-03 | kept | UTF-8 CSV with `;` | Columns split correctly (now via the decoded-string path) | unit |
| TC-04 | kept | Tab-separated `.tsv` | Read like CSV | unit |
| TC-05 | kept | UTF-8 CSV with BOM | Read; first header has no U+FEFF | unit |
| TC-06 | kept | UTF-16 CSV | Read | unit |
| TC-07 | kept | UTF-8 CSV, no BOM: `Owner,City,Gerätetyp` / `Jürgen Müller,Zürich,Laptop` | `Jürgen Müller`, `Zürich`, header `Gerätetyp` exactly; no `Ã` anywhere | unit + e2e (TC-78) |
| TC-08 | kept | ASCII CSV text saved as `.xlsx` | Read | unit |
| TC-62 | new | UTF-8, no BOM: `Owner,Site,Serial` / `Nguyễn Văn Đức,Hà Nội,VN0001` / `Peñalosa Café,Bogotá,CO0002` | `Nguyễn Văn Đức`, `Hà Nội`, `Peñalosa Café`, `Bogotá` exact | unit |
| TC-63 | new | UTF-16LE with BOM, tab-delimited, `fleet.tsv`: `Gerätetyp⇥Seriennummer⇥Benutzer` / `Laptop⇥DE00017⇥Jürgen Müller` | 3 columns; type and serial mapped; user `Jürgen Müller`; serial `DE00017` | unit |
| TC-64 | new | UTF-16BE with BOM: `Serial,City,Owner` / `BE0003,Zürich,Nguyễn An` | 1 asset, `BE0003`; `Zürich`, `Nguyễn An` exact | unit |
| TC-65 | new | windows-1252 bytes, `;`: `Serial;Owner;Note` / `WN0004;J\xFCrgen;Caf\xE9 \x80 99` | Owner `Jürgen`, note `Café € 99` | unit |
| TC-66 | new | UTF-8 BOM + `;`: `Gerätetyp;Seriennummer` / `Portable;FR0005` | Header 0 is `Gerätetyp` (no BOM); type and serial mapped | unit |
| TC-67 | gap | 200 valid UTF-8 rows with `Müller`, then one row with a lone `0xE9` byte | Open: the whole file decodes as windows-1252 (`MÃ¼ller`) | unit |
| TC-68 | new | `sample_assets_1.xlsx` renamed `sample_assets_1.csv` | 19 assets (15 + 4), header rows 4 and 3, same as TC-01 | unit |
| TC-69 | new | Synthetic `.xls` (BIFF8, starts `D0 CF 11 E0`) and `.ods`, each `Serial,RAM` / `000123,16 GB`, renamed `.csv` | Each: 1 asset, serial `000123`, RAM 16 | unit |
| TC-70 | new | `broken.csv` = `50 4B 03 04` + junk; `locked.csv` = `D0 CF 11 E0 A1 B1 1A E1` + 500 zero bytes | "could not be read" error; never decoded as text | unit |
| TC-71 | new | `bom-only.csv` = `EF BB BF`; `utf16-empty.csv` = `FF FE` | "has no data in any sheet" error; no crash | unit |
| TC-72 | new | UTF-16LE BOM: `Serial,Purchased` / `000123,01/02/2025` | Serial `000123`; date text unchanged | unit |
| TC-73 | gap | UTF-16LE **without** BOM: `Serial,RAM` / `NB0006,16 GB` | Open: no assets or a read error; never NUL-polluted values. Today: 0 assets, but NULs reach the mapping headers (`S\u0000e\u0000r…`). Left for a later encoding ticket | unit |
| TC-74 | gap | UTF-8 text `City` / `Zürich` saved as `city.xlsx` | Open: shown as `ZÃ¼rich` today | unit |
| TC-77 | new | UTF-8, no BOM: `sep=;` / `Serial;Owner` / `SP0007;Zoë` | 1 asset `SP0007`, owner `Zoë`; the `sep=;` line is neither header nor asset | unit |
| TC-78 | new | Upload `utf8.csv` (TC-07 bytes) and `utf16.csv` (same rows, UTF-16LE BOM) together | 2 panels, 1 asset each; `Jürgen Müller` shown twice; no `Ã`; no non-GET or cross-origin request | **e2e** |
| TC-115 | new | Upload `win1252.csv` (TC-65 bytes) with `sample_assets_2.csv` | Both panels; `Jürgen` shown; sample 16 assets; no non-GET or cross-origin request | **e2e** |

## AC2: never dropping data silently (G2)
| ID | Status | Input | Expected | Layer |
|---|---|---|---|---|
| TC-21 | **changed** | One sheet: A–C `Model,Serial,RAM` (3 laptops), D–E blank, F–H `Model,Serial,RAM` (3 servers) | **Old:** both extracted, or the second one reported. **New:** 3 assets (laptops); F, G, H `ignore` with `unread` and reason `"<field>" already comes from column A/B/C (…); values here were not read`; badge "3 columns not read — check the mapping". AC2 partly met: splitting is deferred | unit |
| TC-31 | **changed** | `Serial,Serial,Model` / `AA0001,BB0001,Latitude 5440` | **Old:** first used; second shown as Ignore and remappable. **New:** same, plus B carries `unread` with reason `"Serial number" already comes from column A ("Serial"); values here were not read`; badge 1 | unit |
| TC-79 | new | TC-31 layout; user sets B to Serial | B `set by you`; A `ignore`, reason `"serial" moved to another column`, **no** `unread`; badge 0 | unit |
| TC-80 | new | TC-31 layout; user sets B to Ignore | B's `unread` cleared; badge gone | unit |
| TC-81 | new | TC-31 layout; user sets A to Asset tag | B stays `ignore` with `unread`; reason now `"Serial number" is no longer used by another column; map this column to read it` | unit |
| TC-82 | new | `Serial,Serial` / `AA0001,N/A` / `AA0002,-` / `AA0003,` | B not flagged (no real values); no badge | unit |
| TC-83 | new | `Serial,Notes,Notes` / `AA0001,boxed,spare charger` | Both Notes mapped; no `unread`; no badge | unit |
| TC-84 | **changed** | `Serial,Budget code,Phone number` / `AA0001,CC-410,+00 000 0000` | Extra columns `no field matched`, no `unread`; no badge. *Input changed: `Cost centre` and `Owner phone` already map to department and assigned-to by existing synonyms; `Owner phone` → assigned-to is a wrong mapping, tracked in ASSET-6* | unit |
| TC-85 | new | 20-column management-tool export (`unseen-formats.test.ts`: Total storage 476 GB, Free storage 210 GB) | Exactly 1 column not read: `Free storage`, reason names `Total storage`; storage 476; IP never serial | unit |
| TC-86 | new | `sample_assets_1.xlsx` (both sheets), `sample_assets_2.csv`, `unseen_layout.csv` | 0 columns marked "not read" on every sheet | unit |
| TC-89 | **changed** | TC-21 layout, laptops on rows 2–3, servers on rows 2–5 | 2 assets; rows 4–5 skipped with reason `no mapped values`, never empty assets; badge 3. *Wording changed from "no asset fields found" to the reason the app gives* | unit |
| TC-90 | new | Stacked: `Model,Serial,RAM` + 2 laptops, blank row, `Hostname,Serial,RAM` + 2 servers | No asset with serial `Serial`; server rows extracted under their own header | unit |
| TC-87 | new | Upload `dup.csv` = `Serial,Serial,Model` / `AA0001,BB0001,Latitude 5440` | Panel shows 1 asset and a separate "1 column not read — check the mapping" badge; mapping shows the reason; set B to Ignore → badge gone | **e2e** |
| TC-88 | new | Upload `dup.csv`, remove it, upload it again | Badge reads 1, not 2; summary 1 row | **e2e** |
| TC-54 | kept | All 3 bundled samples | 42 rows, 38 computers, 3 not computers, 1 unclear; no "not read" badge | e2e |
| TC-56 | kept | Serial column set to Ignore, then back | 15 flagged, then restored | e2e |

## AC3: mapping columns (G4a headers, G4b bare numbers)
| ID | Status | Input | Expected | Layer |
|---|---|---|---|---|
| TC-24 | kept | Headerless table with units in cells | Columns guessed from content | unit |
| TC-27 | kept | Make, Model Name, S/N, Processor, Memory, HDD/SSD, Display | Mapped to the right fields | unit |
| TC-28 | kept | `Memroy (MB)`, shuffled, Asset ID + Service Tag | Service Tag → serial; Asset ID → asset tag; RAM from MB | unit |
| TC-32 | kept | Gerätetyp, Hersteller, Modell, Seriennummer, Prozessor, Arbeitsspeicher, Festplatte, Bildschirm; `14,0 Zoll` | All 8 mapped by header; screen 14 | unit |
| TC-33 | kept | Type, Marque, Modèle, Numéro de série, Processeur, Mémoire, Disque, Écran; `Portable`, `8 Go` | All mapped by header; Portable → laptop; RAM 8 | unit |
| TC-34 | **changed** | Header `Size` holding `14` | **Old:** Screen, or flagged for the user. **New:** `ignore` with `unread` (bare-number), reason `numbers without a unit: choose RAM, storage or screen size`; counted in the badge | unit |
| TC-35 | kept | 20-column export with an IP column | IP never serial | unit |
| TC-91 | new | `Numéro de série`, `NUMERO DE SERIE`, `Numero de serie`, `No de série`, NFD `Numéro de série` | Each → serial, header score 1 | unit |
| TC-92 | new | `N° de série` / `FR0008` | Serial | unit |
| TC-93 | new | `Bildschirmgröße`, `Bildschirmgrösse`, `Taille écran`, `Diagonale`, `ÉCRAN`, each with `14` | Each → screen; 14 | unit |
| TC-94 | new | `Speicher` / `16 GB`; `Speicherplatz` / `512 GB` | `Speicher` not matched by header; `Speicherplatz` → storage 512 | unit |
| TC-95 | **changed** | `Stock` (3, 5), `Zip` (75001), `Marke` (Dell), `Typo` (x) | `Marke` → manufacturer (German for "brand"); `Stock`, `Zip`, `Typo` not matched by header; Stock not storage; Zip not type. *Changed: was "none matched by header"* | unit |
| TC-96 | new | Header `Numéro de série` | Mapping header stays `Numéro de série`; folding is for matching only | unit |
| TC-107 | new | Headerless `Dell,7HKQ2M3,16` / `Lenovo,PF3XA9B1,8` / `HP,5CG1234XYZ,32`, as CSV and as xlsx with numeric cells | Column C `ignore`, `unread` (bare-number); RAM empty; badge 1 | unit |
| TC-108 | new | Header `Wert`: `14`, `15.6`, `13,3` | `ignore`, `unread` (bare-number) | unit |
| TC-109 | new | Headerless column `16 GB`, `8`, `32GB` | → RAM as today (not all bare) | unit |
| TC-110 | new | Headerless column `16`, `N/A`, `-`, empty | `ignore`, flagged "numbers without a unit" (placeholders ignored); RAM empty; badge 1 | unit |
| TC-111 | new | `Screen` = 14; `Disk` = 512; `Memroy (MB)` = 16384 | 14; 512 GB; 16 GB (recognised headers unchanged) | unit |
| TC-112 | new | `Serial`, `Year` = 2021, 2022; `Qty` = 1, 2; `Price` = 1299 | No value in RAM, storage or screen. `Year` and `Qty` flagged "numbers without a unit"; `Price` `no field matched`, not flagged; badge 2 | unit |
| TC-113 | new | Headerless `00012345`, `00012346`, `00012347` beside `Dell` / `Latitude` | Serial, confidence 0.7 (rule covers RAM/storage/screen only) | unit |

## AC4: values and units (G4a, G4b)
| ID | Status | Input | Expected | Layer |
|---|---|---|---|---|
| TC-29 | kept | `RAM (GB)`=16, `SSD (GB)`=512, `Screen (in)`=14 | 16 GB, 512 GB, 14″ | unit |
| TC-97 | new | `parseScreen`: `14,0 Zoll`, `15,6 Zoll`, `14 ZOLL`, `13 pouces`, `27 pouce` | 14, 15.6, 14, 13, 27; confidence 1 | unit |
| TC-98 | new | `parseRam`: `8 Go`, `16Go`, `512 Mo` | 8, 16, 0.5 | unit |
| TC-99 | new | `parseStorage`: `512 Go`, `1 To`, `1,5 To`, `512 Go SSD`, `1 To HDD`, `256 Go NVMe`, `500 Mo` | 512; 1000; 1500; 512 SSD; 1000 HDD; 256 NVMe; `500 Mo` → null | unit |
| TC-100 | new | `parseRam("8 Go DDR4")` | 8 GB, confidence 1 | unit |
| TC-101 | new | Headerless column `512 Go SSD`, `1 To`, `256 Go` beside a serial column | → storage, not RAM | unit |
| TC-102 | new | `1 to 3 years` (both parsers); headerless `8 to 16 GB`, `4 to 8 GB` | Both parsers null; column not RAM or storage | unit |
| TC-103 | new | `Garantie` = `36 mo`, `24 mo`; `Garantie` = `36 mois`, `24 mois`; `Warranty` = `36 months`, `12 months` | None mapped to RAM or storage; assets' RAM empty | unit |

## AC5: type cells (G4a)
| ID | Status | Input | Expected | Layer |
|---|---|---|---|---|
| TC-01 | kept | Sample 1 | 15 + 4 assets; header rows 4 and 3 | unit |
| TC-02 | kept | Sample 2 | 16 assets | unit |
| TC-104 | new | Type cells: Portable, Ordinateur portable, PC portable, Ordinateur fixe, PC fixe, Serveur, Tablette, Écran, ECRAN, Bildschirm, Imprimante, Drucker, Téléphone, Handy, `Portable ` | laptop ×3, desktop ×2, server, tablet, monitor ×3, peripheral ×2, phone ×2, laptop | unit |
| TC-105 | new | Type cells: `portable SSD`, `Disque dur portable`, `Imprimante portable`, `Portable Monitor` | None is laptop; `Portable Monitor` → monitor | unit |
| TC-106 | new | Free text `HP portable 840 G8 / 16 Go / 512 Go SSD` | Manufacturer HP, model `portable 840 G8`; type, RAM and storage empty (free-text parser unchanged; French units in free text are a known gap) | unit |

## AC2, AC6: hidden sheets (Q3, added after the human's answer)
| ID | Status | Input | Expected | Layer |
|---|---|---|---|---|
| TC-23 | **changed** | xlsx with sheets `Visible` and `Old` (hidden), each `Model,Serial` + 1 row | **Old:** reported as hidden, or skipped with a note. **New:** both sheets read (2 assets); `Old` shows a highlighted "hidden sheet" badge with the note; `Visible` has no badge | unit + e2e (TC-119) |
| TC-116 | new | Same, `Old` very hidden (Hidden = 2) | Same as TC-23: read, badge shown | unit |
| TC-117 | new | The 3 bundled samples | No sheet marked hidden | unit |
| TC-118 | new | `.ods` with a hidden sheet | Gap: read, but no badge (SheetJS gives no hidden flag for `.ods`) | unit |
| TC-119 | new | Upload the TC-23 file | The "hidden sheet" badge is visible next to `Old` only; both assets in the table | **e2e** |

## AC4, AC9: status kept as a field (Q4, added after the human's answer)
| ID | Status | Input | Expected | Layer |
|---|---|---|---|---|
| TC-53 | **changed** | `Model,Serial,Status` / `Latitude 5420,ABC12345,Disposed` / `Latitude 7400,DEF67890,Stolen` | **Old:** kept as a field, or excluded from the active count. **New:** `Status` → status field; values `Disposed`, `Stolen` kept as typed; both rows still laptops and computers; counts unchanged | unit |
| TC-120 | new | One table per header (status takes one column): `Status`, `Asset status`, `Lifecycle`, `Statut`, `État`, `Zustand`, each beside `Serial` and holding `In use` | Each → status. `État` depends on the G4a diacritic folding | unit |
| TC-121 | new | Header `State` with `CA`, `NY` | Not status (and not any core field) | unit |
| TC-122 | new | Headerless column `In use`, `Disposed`, `In repair` beside serials | Not mapped to status (header-only field); `no field matched` | unit |
| TC-123 | new | TC-53 file exported as CSV and JSON | CSV has a `status` column with `Disposed`/`Stolen`; JSON has `"status"`; a status cell `=HYPERLINK(...)` is neutralised | unit |

## Pre-submission review (found by a full code review on 13 Dec; each seen red before the fix)
| ID | Status | Input | Expected | Layer |
|---|---|---|---|---|
| TC-124 | new | .xlsx: header `Model,Serial,RAM,CPU,Owner`, one data row, `Paris office` merged across the row, two more data rows | One table, 3 assets; the merged row is skipped as `section or note row ("Paris office")` | unit |
| TC-125 | new | .xlsx: `Laptops` merged across the row right under the header, then two data rows | 2 assets; `Laptops` skipped as a section row, not an asset | unit |
| TC-126 | new | Headers `RAM Type`, `Memory type`, `Disk Type`, `Storage type`, `Drive type`, `CPU type` | None is read as the asset type; `Device Type` still is | unit |
| TC-127 | new | `Model,Asset Serial Number` / `Latitude 5420,AB12345` | `Asset Serial Number` → serial (not asset tag); `Asset Tag`, `Asset ID` still → asset tag | unit |
| TC-128 | new | `Thing,Who,Where` CSV; map Thing → Model, then Who → Serial, then click Hide | Mapping stays open after the first fix (second dropdown still usable); Hide closes it | **e2e** |
| TC-129 | new | Export a row whose sheet name starts with a tab and whose notes start with a carriage return, each followed by `=1+1` | Both cells are prefixed with `'` in the CSV | unit |

## AC10: performance and limits
| ID | Status | Input | Expected | Layer |
|---|---|---|---|---|
| TC-14 | kept | 5,000-row sheet | < 1.5 s | unit |
| TC-75 | new | 5,000-row CSV (`Serial,RAM,Storage,Owner`, owner `Jürgen Müller`), once UTF-16LE BOM, once windows-1252 | `readWorkbook` + `extractWorkbook` < 1.5 s each | unit |
| TC-76 | new | UTF-8 no-BOM CSV with header + 20,001 data rows | 2 rows truncated, with the same notice as an xlsx | unit |
| TC-114 | new | 5,000-row sheet with DE/FR headers and `Go`/`Zoll` values | < 1.5 s | unit |

## Automation warranted
- **e2e** TC-78 and TC-115 (encoding in the browser) and TC-87 and TC-88 (the "not read" badge). Both behaviours
  failed in the last run (TC-07, TC-21).
- **e2e** TC-119 (hidden-sheet badge). Not regressed before, but the badge is the whole requirement and is only
  visible in the browser. It is one more upload in the existing spec.
- Everything else is unit.

## Test debt and named gaps
- No real Excel "Unicode Text", password-protected or Numbers export as a fixture; synthetic bytes stand in.
- Named gaps, not fixed this round: TC-67 (mixed encoding), TC-73 (UTF-16 without BOM), TC-74 (UTF-8 text saved
  as `.xlsx`), free-text French units (TC-106 is a snapshot), table splitting (TC-21 partly met), and the hidden flag
  for `.ods` (TC-118).
- TC-22 (transposed layout, one asset per column) gives junk assets and no message, on this build and on `08dc624`.
  Pre-existing; the first run's Pass was recorded on a `Label:` sheet. Tracked in ASSET-7.

---

# Round 1 (original build)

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
