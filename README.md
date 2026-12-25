# Asset Extractor

Upload any spreadsheet of computer assets (.xlsx, .xls, .csv, .tsv, .ods) and get back a clean, reviewable
inventory: asset type, manufacturer, model, serial, CPU, RAM, storage and screen size. It works whatever the
layout: header on row 4, synonyms like "Make" / "S/N" / "HDD/SSD", specs crammed into one cell, extra tabs,
hidden sheets, footers, section rows, German or French headers, and CSVs saved as UTF-16 or windows-1252.

**Live:** https://assets.nhutfessional.com

```bash
npm ci
npm run dev        # http://localhost:3000, then click a sample or drop your own files
npm test           # 238 unit tests (extraction pipeline, upload ordering, AI request and Lambda)
npm run e2e        # 20 browser tests on the dev (AI on) build (first run: npx playwright install chromium)
npm run e2e:prod   # the 14 core browser tests on the uat/prod (AI off) build
npm run typecheck  # generates Next.js route types, then tsc
npm run build      # static site in out/
python3 -m http.server 3000 -d out   # serve the build locally
```

Node 22+. Parsing runs client-side and nothing leaves the browser; the only exception is the opt-in AI suggestions on
the dev site ([below](#ai-suggestions-dev-site-only)). The build is a
static export served from S3 behind CloudFront ([docs/deploy.md](docs/deploy.md)).

## What you get

- **Upload** several files at once (drag & drop or picker), or one click on a bundled sample.
- **Review table.** Every value is normalised (`32768 MB` → 32 GB, `4 x 1.92TB SSD` → 7.68 TB SSD,
  `Notebook` → laptop). Values below 60 % confidence are highlighted, and hovering any value shows the source
  text it came from.
- **Fix the mapping.** For each sheet, see which field every column was mapped to, with confidence and the reason
  ("header "S/N" matches serial number; 100 % of values look like serial number"). Change a dropdown and that
  table re-extracts instantly.
- **Data quality.** Non-computers are flagged (monitor, keyboard). Ambiguous rows are left for review (a NAS),
  not silently counted. Duplicate serials are flagged across sheets and files, as are missing serials and
  low-confidence fields. Skipped rows are listed with a reason (`summary row ("TOTAL")`, `repeated header row`,
  `section or note row ("London office")`).
- **Nothing dropped silently.** A column that holds real values but isn't read is marked "not read" with the
  reason, and the file shows a badge ("1 column not read — check the mapping"). Two cases trigger it: a second
  column for a field that is already taken (two "Serial" columns, or a second table beside the first), and a
  column of bare numbers (`16`, `14`, `512`) that could be RAM, storage or screen size. The app asks rather
  than guesses.
- **Hidden sheets** are read, and marked with a "hidden sheet" badge and a note, since they often hold old data.
- **Other languages.** German and French headers (`Seriennummer`, `Numéro de série`, `Écran`), units (`8 Go`,
  `1 To`, `14,0 Zoll`, `13 pouces`) and type words (`Portable`, `Serveur`, `Drucker`) are recognised. Accents
  are folded for matching only; the header is shown as written.
- **Status** (`Status`, `Lifecycle`, `Statut`, `Zustand`…) is kept as a field and exported.
- **Fleet summary**: counts by type and manufacturer. **Export** to clean CSV or JSON.
- **Failure paths** each say what happened:
  - wrong file type
  - empty file
  - corrupted or encrypted file
  - sheet with no table
  - key-value layout ("this sheet lists one asset as label/value pairs…")
  - sheet cut off at the row limit

  A table where no column could be recognised opens its mapping screen straight away, so the user can rescue it.
  One bad file never blocks the others.

## How it works

```
file ──► read-workbook ──► locate-table ──► map-columns ──► extract (+ parse-specs, normalise) ──► quality ──► UI / export
         string grid        header row(s)     column → role    one Asset per row, every field       duplicates,
         per sheet          per table         + confidence     = {value, raw, confidence, source}   warnings
```

All logic is pure TypeScript in `src/lib/extract/` (no React), so each stage is unit-tested on its own.

| Stage | Key idea |
|---|---|
| `read-workbook.ts` | SheetJS → string grid. CSV is read as raw text, so dates aren't re-interpreted and leading zeros survive. Text encoding: a BOM decides (UTF-8, UTF-16 LE/BE); otherwise strict UTF-8, falling back to windows-1252. A workbook renamed `.csv` is recognised by its first bytes and read as a workbook. Long numeric serials are kept out of scientific notation. Merged cells are spread across their range. Hidden sheets are read and marked. |
| `locate-table.ts` | A row is a header when ≥ 2 of its cells are known field names (with no digits, so data like "1TB SSD" can't count) and they make up at least half the row. A wide export also qualifies with ≥ 3 *exact* names, e.g. 20 Intune columns of which only Manufacturer / Model / Serial number matter. Matching here is exact or contains, never fuzzy, and cached per text, so a 5,000-row sheet takes milliseconds. Each header starts a table, and an identical repeated header continues the current one. No header found → the first all-text row above rows with digits, or headerless. A label/value layout is detected and reported instead of parsed. |
| `field-dictionary.ts` | Per field: header synonyms in English, German and French (with exclusions: "Asset Tag" is never a serial, "Service Tag" is; "State" is a region, not a status), a fuzzy match for typos ("Memroy"), and a content test (does this cell look like a CPU / RAM / serial…). Headers are lower-cased and accent-folded before matching. |
| `map-columns.ts` | score = 0.6 · header + 0.4 · content. With no header row, content alone. With an unrecognised header, content × 0.8, and only for the core asset fields (type, make, model, serial and specs). A header that clearly names a field beats a content-only guess at another one ("Total storage" holding `476 GB` is storage, not RAM). Greedy one-to-one assignment, best evidence first. A column that loses its field to a better one, or that holds only bare numbers with no unit in the cell or header, is left as Ignore and marked "not read" with the reason. |
| `parse-specs.ts` | Free text such as `"HP EliteBook 840 G8 / i5 / 16GB / 256GB SSD / 14in"` → brand, model (text up to the first separator or spec), CPU regexes (Intel / AMD / Apple / Xeon…), sizes and screen. **RAM vs storage**: a keyword (`RAM`, `SSD`…), a `TB` unit or an `N x` multiplier decides first. Of the unlabelled sizes, the first is RAM and the rest are storage. This is the order people write specs in, and it gets `R650 (2x Xeon, 512GB, 6x 3.84TB SSD)` right where a size cut-off would not. |
| `normalise.ts` | Units from the cell or the header (`Mem (MB)`; size units win over "in" in `Storage (in TB)`). Range checks, thousands separators (`16,384`), module counts (`2 x 8GB`), placeholders (`N/A`, `-`, `TBC`). |
| `vocabulary.ts` | Brands and aliases (HP ≠ HPE), product families (OptiPlex → Dell desktop, ProLiant → HPE server), type words. |
| `quality.ts` / `export.ts` | Cross-file warnings. CSV export guards against formula injection. |

**Confidence** = how well the value parsed × how sure we are about its column (softened, `0.5 + 0.5 · column`).
An explicit column always beats a value parsed out of free text, and parsed values only fill gaps.

## Decisions and trade-offs

- **Deterministic heuristics, not an LLM, as the core.** Every guess has a score and a reason the user can see
  and correct. It runs offline and for free, the data stays private, and it can be tested. An LLM's failure mode
  is a plausible but wrong value; this app's is a visible low-confidence guess with a one-click fix.
  An LLM is the next layer, not a replacement: see [AI suggestions](#ai-suggestions-dev-site-only).
- **Flag, don't guess.** When the evidence is split (a column of bare `16`s, a second Serial column), the app
  marks the column "not read" and asks, rather than picking one and hiding the other.
- **Client-side only in production.** No upload endpoint to secure, and no data retention questions. The AI
  endpoint exists for the dev site only.
- **Large tables render only the rows in view.** Above 200 rows the table draws the rows on screen plus a few
  either side (`@tanstack/react-virtual`); smaller tables are drawn whole so the browser's find still works.
  A search box (model, serial, CPU, manufacturer, type, sheet) covers find for large tables. On a 20,000-row CSV
  this took switching a filter from ~1.2 s to ~5 ms and the page from ~320,000 elements to under 1,000.
- **SheetJS 0.20.3 from the vendor CDN**: the npm registry copy (0.18.5) has known advisories.
- **Not built:**
  - Mapping memory per file layout.
  - A Web Worker for very large files. Sheets are capped at 20k rows, and the app says so when it cuts one.
  - Splitting two tables that sit side by side on one sheet. The right-hand one is marked "not read" instead.
  - A password prompt for encrypted workbooks. Today they get a "could not be read… may be password-protected"
    message.
  - Day/month disambiguation for dates (shown as written).

## Known limitations

These come from the test-case run against the current build (123 cases: 112 pass, 5 fail, 2 partial, 4 open).
Each one is tracked; none is hidden.

| Input | Today | Why not yet |
|---|---|---|
| Transposed sheet (one asset per column) | Junk assets, no message | Needs layout detection; its own ticket |
| Headerless free-text description beside a serial | Read as CPU, not parsed as a description | Needs a "this column is prose" rule |
| `1920x1080 14"` | Screen size empty | Resolution pattern hides the size |
| Purchase date as an Excel day number (`44500`) | Shown as a number | Needs date detection per column |
| Printer (`HP LaserJet M404`), VM (`VMware VM web01`) | Not recognised / left unclear | Vocabulary gap |
| `Chromebook HP 14` | Model shown as "14" | Brand after the family name |
| UTF-16 without a BOM; one bad byte in a UTF-8 file; UTF-8 text saved as `.xlsx` | Garbled text | Encoding guesses that need more than a BOM check |
| Hidden sheet in `.ods` | Read, but no badge | SheetJS doesn't report it for `.ods` |
| Headers in other languages (Vietnamese, Japanese, Spanish…) | Column left unmapped or marked "not read" | Dictionary covers English, German, French |

Most of the last column is "a rule nobody has written yet", which is exactly where an AI layer pays off.

## AI suggestions (dev site only)

Rules first, AI for what's left. The rule pipeline stays the core and runs first, unchanged. An AI step only
looks at what the rules already flag as uncertain:

```
file ──► rule pipeline ──► confident values ──────────────────────────────────► review table
                      └──► "not read" columns, "needs review" rows
                                   │  only if the user presses "Ask AI" and confirms the preview
                                   ▼
                       send the minimum: the header + ~5 sample values of that column
                                   ▼
                       suggestion: field + reason, labelled "AI" ──► user accepts or rejects
```

- **Off by default.** With it off, the app behaves exactly as it does now and every existing test still holds.
- **Minimum data.** Never the whole file; the user sees what will be sent before it is sent.
- **Suggest, don't decide.** A suggestion goes through the same mapping screen as a manual fix.
- **Never sent:** columns mapped to serial, hostname, asset tag or assigned-to, or holding a second serial column.
- **No API key anywhere.** `POST /api/suggest-mapping` goes through the dev CloudFront distribution to API Gateway
  (1 request/s, burst 5) and a Lambda that calls the OpenAI API with a key kept in AWS Secrets Manager. A DynamoDB
  counter caps calls at 200 per UTC day; the Lambda logs counts and outcomes, never cell text. Code:
  `src/lib/ai/`, `src/components/AiSuggest.tsx`, `services/suggest-mapping/`, `infra/ai-assist/template.yaml`.
- **Dev only, by build.** `scripts/deploy.sh` builds dev with `NEXT_PUBLIC_AI_ASSIST=on` and uat/prod with `off`,
  which drops the AI code from the bundle; the uat/prod deploy fails if it is still there.
- **Testable.** Unit tests cover what may be sent and how replies are checked; browser tests stub the endpoint and
  check preview → send → accept / reject, errors and a reply that arrives after the mapping changed.

## Testing

`npm test` runs 238 Vitest unit tests (plus one skipped in Node and covered in the browser), covering:
- the two provided samples, end to end
- `upload-requests.test.ts`: re-uploading a file while an older copy is still loading keeps the newer
  result, and removing a file discards anything still in flight for it
- `unseen-formats.test.ts`, covering cases neither sample has: a 20-column management-tool export, Excel
  thousands formatting, an unmappable table, a 5,000-row timing check, the row limit, `5G` modems, GPU memory,
  "Intel Core i7…" without a computer brand, `1920x1080`, a dock mentioned next to "laptops"
- `fixtures/unseen_layout.csv`, a deliberately awkward file (typo'd and unit-bearing headers, Asset ID next to
  Service Tag, section rows, a repeated header, a total row, a leading-zero serial, a duplicate)
- headerless, merged-header, key-value and no-table sheets, and section labels merged across an .xlsx row
- unit normalisation, free-text parsing, mapping overrides, export, and read errors
- `read-workbook.test.ts`: UTF-8 with and without BOM, UTF-16 LE/BE, windows-1252, `sep=;`, workbooks renamed
  `.csv`, BOM-only files, hidden and very hidden sheets
- `local-languages.test.ts`: German and French headers, units and type words, accent folding
- `unread-columns.test.ts` and `bare-numbers.test.ts`: when a column is marked "not read", and when it must not be
- `status-field.test.ts`: status headers, "State" not taken as status, status in the export

Key fixes were mutation-checked: each was reverted to confirm a test fails. Four tests that couldn't fail were
found this way and rewritten, and one duplicated fix was removed.

`npm run e2e` builds the static site and runs 14 Playwright tests in Chromium against it:
- all three samples load and the summary adds up (42 rows, 38 computers, 3 not computers, 1 unclear)
- changing a column mapping re-extracts the table, and changing it back restores it
- a file with no recognisable columns opens its mapping and can be fixed by hand
- a PDF, a corrupt `.xlsx` and an empty CSV each get their own message, and earlier results stay
- removing a file drops its assets; CSV export has a header and one row per asset
- an uploaded file causes no request other than same-origin GETs (the app's own assets)
- UTF-8, UTF-16 and windows-1252 CSVs show the same accented names
- a second Serial column shows the "not read" badge until the user decides, and a re-upload counts it once
- a hidden sheet is read and marked next to its name
- a 5,000-row file renders only the rows in view, every row can still be scrolled to, and search finds a row by serial

Beyond the automated tests, the requirements are kept as 123 numbered test cases (input → expected), each run
recorded as pass / fail / partial / open with how it was proven. Fails are not edited into passes; they are
listed under [Known limitations](#known-limitations).

Each was seen failing: breaking the remap, remove, result-merge or export code, or posting the file to a
server, turns the matching test red.

## How AI was used

I built this with Claude Code (an AI coding assistant), driving it through a fixed workflow and reviewing its
output at each gate:

1. **Analysis.** Requirements and the two samples were analysed cell by cell into an evidence table
   (`work/ASSET-1/rca.md`).
2. **Plan.** A spec with options considered and the chosen design (`work/ASSET-1/spec.md`), plus a validation
   plan mapping each requirement to a test (`work/ASSET-1/validation.md`).
3. **Independent reviews.** Separate read-only reviewer agents (no edit or write tools) checked the analysis and
   challenged the plan and the final diff; a QA agent designed the test cases and re-ran them. Every fix was
   mutation-checked: reverted to confirm a test fails. Findings and what was done about them are recorded in
   `work/ASSET-1/` (e.g. reading units from headers, Asset Tag vs Service Tag, the RAM/storage rule, wide
   exports, a 13-second freeze on 5,000 rows that is now milliseconds).
4. **Implementation.** Tests were seen failing before passing. Running the code against the samples surfaced
   real bugs that reading the code had missed: data rows mistaken for headers, and "8GB 256GB SSD" read as two
   disks.
5. **A second round from the test results.** Running the full test-case list against the first build showed
   what was still failing (garbled UTF-16 and windows-1252 text, a second table silently dropped, German and
   French headers unmapped, bare `14` guessed as a screen size). The analysis was refreshed, the product
   decisions (warn rather than guess; read hidden sheets but mark them) were mine, and the fixes went through
   the same plan → tests-first → review loop.
6. **A pre-submission review.** A fresh reviewer read the whole codebase; running its findings on real input
   confirmed three more bugs (a section label merged across an .xlsx row dropping the rows after it, "RAM Type"
   read as the asset type, "Asset Serial Number" read as the asset tag) and a mapping panel that closed in the
   middle of a fix. Each got a failing test first.

Around that loop:
- **Tickets and test cases** live in Jira: each requirement has numbered test cases (input → expected) in a
  `Test cases` subtask, and every run is posted there as pass / fail / partial / open with how it was proven.
  Nothing is written to Jira without my go-ahead on a draft.
- **Two hooks** enforce rules the assistant could otherwise skip: no code edit before the team's lessons file has
  been read in that turn, and no shell command that reads secrets or touches the deployment buckets directly.
- **Deploys** (`/deploy`) go dev → uat → prod through one script with live checks, with my "go" for each
  environment.

I decided the design, the trade-offs and every product question; the assistant wrote most of the code and
tests under those rules, and I can walk through any part of it.

The project rules the assistant worked under are in `CLAUDE.md` and `.claude/`.

In production the app uses no AI at runtime; the dev site has the opt-in suggestions above.
