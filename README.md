# Asset Extractor

Upload any spreadsheet of computer assets (.xlsx, .xls, .csv, .tsv, .ods) and get back a clean, reviewable
inventory: asset type, manufacturer, model, serial, CPU, RAM, storage and screen size. It works whatever the
layout: header on row 4, synonyms like "Make" / "S/N" / "HDD/SSD", specs crammed into one cell, extra tabs,
footers, section rows.

**Live:** https://assets.nhutfessional.com

```bash
npm ci
npm run dev        # http://localhost:3000, then click a sample or drop your own files
npm test           # 83 unit tests (extraction pipeline + upload ordering)
npm run e2e        # 7 browser tests on the static build (first run: npx playwright install chromium)
npm run build      # static site in out/
python3 -m http.server 3000 -d out   # serve the build locally
```

Node 22+. Nothing leaves the browser: parsing runs client-side, with no backend and no API keys. The build is a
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
| `read-workbook.ts` | SheetJS → string grid. CSV is read as raw text, so dates aren't re-interpreted and leading zeros survive. Long numeric serials are kept out of scientific notation. Merged cells are spread across their range. |
| `locate-table.ts` | A row is a header when ≥ 2 of its cells are known field names (with no digits, so data like "1TB SSD" can't count) and they make up at least half the row. A wide export also qualifies with ≥ 3 *exact* names, e.g. 20 Intune columns of which only Manufacturer / Model / Serial number matter. Matching here is exact or contains, never fuzzy, and cached per text, so a 5,000-row sheet takes milliseconds. Each header starts a table, and an identical repeated header continues the current one. No header found → the first all-text row above rows with digits, or headerless. A label/value layout is detected and reported instead of parsed. |
| `field-dictionary.ts` | Per field: header synonyms (with exclusions: "Asset Tag" is never a serial, "Service Tag" is), a fuzzy match for typos ("Memroy"), and a content test (does this cell look like a CPU / RAM / serial…). |
| `map-columns.ts` | score = 0.6 · header + 0.4 · content. With no header row, content alone. With an unrecognised header, content × 0.8, and only for spec fields. A header that clearly names a field beats a content-only guess at another one ("Total storage" holding `476 GB` is storage, not RAM). Greedy one-to-one assignment, best evidence first. |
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
  An LLM fallback for low-confidence rows would slot in after `parseSpecs` (same `ParsedSpecs` shape). It is not
  built.
- **Client-side only.** No upload endpoint to secure, and no data retention questions.
- **SheetJS 0.20.3 from the vendor CDN**: the npm registry copy (0.18.5) has known advisories.
- **Not built:**
  - Mapping memory per file layout.
  - A Web Worker for very large files. Sheets are capped at 20k rows, and the app says so when it cuts one.
  - Transposed tables.
  - Day/month disambiguation for dates (shown as written).

## Testing

`npm test` runs 83 Vitest unit tests, covering:
- the two provided samples, end to end
- `upload-requests.test.ts`: re-uploading a file while an older copy is still loading keeps the newer
  result, and removing a file discards anything still in flight for it
- `unseen-formats.test.ts`, covering cases neither sample has: a 20-column management-tool export, Excel
  thousands formatting, an unmappable table, a 5,000-row timing check, the row limit, `5G` modems, GPU memory,
  "Intel Core i7…" without a computer brand, `1920x1080`, a dock mentioned next to "laptops"
- `fixtures/unseen_layout.csv`, a deliberately awkward file (typo'd and unit-bearing headers, Asset ID next to
  Service Tag, section rows, a repeated header, a total row, a leading-zero serial, a duplicate)
- headerless, merged-header, key-value and no-table sheets
- unit normalisation, free-text parsing, mapping overrides, export, and read errors

Key fixes were mutation-checked: each was reverted to confirm a test fails. Four tests that couldn't fail were
found this way and rewritten, and one duplicated fix was removed.

`npm run e2e` builds the static site and runs 7 Playwright tests in Chromium against it:
- all three samples load and the summary adds up (42 rows, 38 computers, 3 not computers, 1 unclear)
- changing a column mapping re-extracts the table, and changing it back restores it
- a file with no recognisable columns opens its mapping and can be fixed by hand
- a PDF, a corrupt `.xlsx` and an empty CSV each get their own message, and earlier results stay
- removing a file drops its assets; CSV export has a header and one row per asset
- an uploaded file causes no request other than same-origin GETs (the app's own assets)

Each was seen failing: breaking the remap, remove, result-merge or export code, or posting the file to a
server, turns the matching test red.

## How AI was used

I built this with Claude Code (an AI coding assistant), driving it through a fixed workflow and reviewing its
output at each gate:

1. **Analysis.** Requirements and the two samples were analysed cell by cell into an evidence table
   (`work/ASSET-1/rca.md`).
2. **Plan.** A spec with options considered and the chosen design (`work/ASSET-1/spec.md`), plus a validation
   plan mapping each requirement to a test (`work/ASSET-1/validation.md`).
3. **Independent reviews.** Separate read-only reviewer agents challenged the analysis, the plan and the final
   diff, and a QA agent re-ran the tests and mutated the code. Their findings and what was done about them are
   recorded in `work/ASSET-1/` (e.g. reading units from headers, Asset Tag vs Service Tag, the RAM/storage
   rule, wide exports, a 13-second freeze on 5,000 rows that is now milliseconds).
4. **Implementation.** Tests were seen failing before passing. Running the code against the samples surfaced
   real bugs that reading the code had missed: data rows mistaken for headers, and "8GB 256GB SSD" read as two
   disks.

The project rules the assistant worked under are in `CLAUDE.md` and `.claude/`.

The app itself uses no AI at runtime.
