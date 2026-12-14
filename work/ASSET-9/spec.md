# ASSET-9 — Render only the rows in view for large asset tables

## Summary
The asset table drew every row. On a 20,000-row CSV that is ~320,000 elements; switching a filter took ~1.2 s
and the page held ~295 MB of JS heap. Above 200 rows the table now renders only the rows in view.

## What changes
- `src/components/AssetTable.tsx`
  - `useVirtualizer` (`@tanstack/react-virtual` 3.14.32, pinned) over the filtered rows, enabled above 200 rows.
    Rows are measured (`measureElement`), so wrapped CPU text and several warnings keep their real height.
    Spacer rows above and below keep the `<table>` and its column widths.
  - The table wrapper becomes a scroll region (`role="region"`, "Asset rows", focusable) capped at 70vh only when
    virtual; the header is sticky.
  - A search box filters by the text a reviewer sees (type, manufacturer, model, serial, CPU, sheet), since the
    browser's find cannot see rows that are not rendered. Tab counts follow the search.
- `package.json` / lock: the new dependency.

## Why this is the right size
200 rows or fewer render exactly as before, so browser find, the existing e2e tests and small files are unchanged.
Fixed-height windowing without a library would have to clip the Notes and CPU columns.

## Side-effect ledger
1 callers: `AssetTable` has one caller (`AssetExtractor.tsx`); props unchanged.
2 stored data: none. 3 timing: rendering only; no async added.
6 security: new dependency reviewed — MIT, no install scripts, one dependency (`@tanstack/virtual-core`),
`npm audit` 0 vulnerabilities; it makes no network requests (D1 holds).
7 user-visible: large tables scroll inside a 70vh region; search box added; export unchanged (all assets).
8 rollback: revert the commit and redeploy. 9 tests: 2 new e2e. 10 deploy: no env var or config (D3).

## Shared types
None changed.

## Known adjacent — not in scope
- `src/lib/extract/read-workbook.ts` — parsing still runs on the main thread (~0.3 s for 20,000 rows); a Web Worker
  stays in README "Not built".
- `src/components/AssetTable.tsx` — export ignores the filter and the search, as before.
