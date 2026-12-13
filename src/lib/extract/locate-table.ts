import type { RawSheet, TableLocation } from "./types";
import { headerScore, isCombinedHeader, MAPPABLE_ROLES, type MappableRole } from "./field-dictionary";

type HeaderMatch = "exact" | "contains" | null;

/**
 * Whether one cell names a known field. Fuzzy matching is skipped here: it scores at most 0.7, below
 * the 0.85 bar, and running it on every cell of a large sheet is what made detection slow.
 * Cells with digits never count: labels rarely have them, data like "1TB SSD" or "Meeting room 2" does.
 */
function matchHeaderCell(cell: string, cache: Map<string, HeaderMatch>): HeaderMatch {
  const cached = cache.get(cell);
  if (cached !== undefined) return cached;
  let match: HeaderMatch = null;
  if (cell !== "" && !/\d/.test(cell)) {
    if (isCombinedHeader(cell)) match = "contains";
    for (const role of MAPPABLE_ROLES) {
      const score = headerScore(cell, role, { fuzzy: false });
      if (score === 1) {
        match = "exact";
        break;
      }
      if (score >= 0.85) match = "contains";
    }
  }
  cache.set(cell, match);
  return match;
}

function filledCount(row: string[]): number {
  return row.filter((cell) => cell !== "").length;
}

function digitCellCount(row: string[]): number {
  return row.filter((cell) => /\d/.test(cell)).length;
}

const MIN_HEADER_HITS = 2;
/** Share of a row's filled cells that must be known field names for it to be a header… */
const MIN_HEADER_RATIO = 0.5;
/** …unless it has this many exact field names (wide exports with dozens of unrelated columns). */
const MIN_EXACT_HITS_ANY_RATIO = 3;

function isHeaderRow(row: string[], cache: Map<string, HeaderMatch>): boolean {
  const filled = filledCount(row);
  // A label merged across the row repeats in every cell ("Paris office" ×5); that is one label, not a header.
  if (new Set(row.filter((cell) => cell !== "")).size < 2) return false;
  const matches = row.map((cell) => matchHeaderCell(cell, cache));
  const hits = matches.filter(Boolean).length;
  const exact = matches.filter((match) => match === "exact").length;
  return filled >= 2 && hits >= MIN_HEADER_HITS && (hits / filled >= MIN_HEADER_RATIO || exact >= MIN_EXACT_HITS_ANY_RATIO);
}

export type LocateResult =
  | { kind: "tables"; tables: TableLocation[] }
  | { kind: "empty" }
  | { kind: "no-table" }
  | { kind: "key-value" };

/**
 * Key-value sheets ("Serial: X" / "RAM: 16GB" going down column A) describe one asset vertically.
 * Detect them so we can say so instead of producing confident junk.
 */
function looksKeyValue(rows: string[][]): boolean {
  const keyRoles = new Set<MappableRole>();
  for (const row of rows.slice(0, 40)) {
    const key = row[0]?.replace(/:$/, "") ?? "";
    if (filledCount(row) < 2 || filledCount(row) > 3) continue;
    for (const role of ["serial", "cpu", "ram", "storage", "model", "manufacturer"] as const) {
      if (headerScore(key, role, { fuzzy: false }) >= 0.85) keyRoles.add(role);
    }
  }
  return keyRoles.size >= 3;
}

/**
 * Find the data tables in a sheet. A row naming known fields is a header and starts a table;
 * the table runs until the next different header row. With no such row, a first row of words above
 * rows with numbers is taken as an unknown header; otherwise the sheet is headerless.
 */
export function locateTables(sheet: RawSheet): LocateResult {
  const { rows } = sheet;
  const nonEmpty = rows.map(filledCount);
  if (nonEmpty.every((count) => count === 0)) return { kind: "empty" };

  const cache = new Map<string, HeaderMatch>();
  const headerRows: number[] = [];
  rows.forEach((row, index) => {
    if (!isHeaderRow(row, cache)) return;
    const previous = headerRows.at(-1);
    // The same header repeated (page breaks in an export) continues the table; extraction skips the row.
    if (previous !== undefined && rows[previous].join("\u0000") === row.join("\u0000")) return;
    headerRows.push(index);
  });

  if (headerRows.length > 0) {
    const tables = headerRows
      .map((headerRow, i) => ({
        headerRow,
        firstDataRow: headerRow + 1,
        endRow: headerRows[i + 1] ?? rows.length,
      }))
      // A header row repeated right under another (or with no data) is not a table of its own.
      .filter((table) => rows.slice(table.firstDataRow, table.endRow).some((row) => filledCount(row) >= 2));
    if (tables.length > 0) return { kind: "tables", tables };
  }

  if (looksKeyValue(rows)) return { kind: "key-value" };

  const firstRow = nonEmpty.findIndex((count) => count >= 2);
  if (firstRow === -1) return { kind: "no-table" };
  const candidate = rows[firstRow];
  const next = rows.slice(firstRow + 1).find((row) => filledCount(row) >= 2);
  // An unrecognised header is mostly words above rows that carry numbers (serials, sizes, dates).
  if (next !== undefined && digitCellCount(candidate) < digitCellCount(next) && digitCellCount(candidate) <= 1) {
    return { kind: "tables", tables: [{ headerRow: firstRow, firstDataRow: firstRow + 1, endRow: rows.length }] };
  }
  return { kind: "tables", tables: [{ headerRow: null, firstDataRow: firstRow, endRow: rows.length }] };
}

/**
 * Header text for each column. When the row above the header is a sparse "group" row
 * (e.g. "Hardware" merged over CPU / RAM / Disk), its text is prefixed so both survive.
 */
export function headerTexts(sheet: RawSheet, location: TableLocation): string[] {
  const width = sheet.rows[0]?.length ?? 0;
  if (location.headerRow === null) return Array.from({ length: width }, () => "");
  const header = sheet.rows[location.headerRow];
  const above = location.headerRow > 0 ? sheet.rows[location.headerRow - 1] : undefined;
  const aboveIsGroupRow =
    above !== undefined &&
    filledCount(above) >= 1 &&
    filledCount(above) < filledCount(header) &&
    above.every((cell) => cell === "" || !/\d/.test(cell)) &&
    // A title row spans one cell; a group row sits over the columns it groups.
    new Set(above.filter(Boolean)).size < above.filter(Boolean).length;
  return header.map((cell, index) => {
    const group = aboveIsGroupRow ? above[index] : "";
    if (!cell) return group;
    return group && group !== cell ? `${group} ${cell}` : cell;
  });
}
