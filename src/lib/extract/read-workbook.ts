import * as XLSX from "xlsx";
import type { CellObject, WorkSheet } from "xlsx";
import type { RawSheet } from "./types";

export const ACCEPTED_EXTENSIONS = [".xlsx", ".xlsm", ".xls", ".csv", ".tsv", ".ods"] as const;
const TEXT_EXTENSIONS = new Set([".csv", ".tsv"]);
/** Larger sheets are truncated: the browser would struggle and nobody reviews 50k rows by eye. */
export const MAX_ROWS_PER_SHEET = 20_000;

export type ReadErrorKind = "unsupported" | "empty" | "unreadable";

export class WorkbookReadError extends Error {
  constructor(
    message: string,
    readonly kind: ReadErrorKind,
  ) {
    super(message);
    this.name = "WorkbookReadError";
  }
}

function extensionOf(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  return dot === -1 ? "" : fileName.slice(dot).toLowerCase();
}

function startsWith(bytes: Uint8Array, prefix: readonly number[]): boolean {
  return bytes.length >= prefix.length && prefix.every((byte, index) => bytes[index] === byte);
}

/** A zip (xlsx/xlsm/ods) or OLE (xls) file, whatever its extension says. */
function isBinaryContainer(bytes: Uint8Array): boolean {
  return startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]) || startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0]);
}

/** CSV text from a byte order mark, else strict UTF-8, else windows-1252. TextDecoder drops the BOM itself. */
function decodeText(bytes: Uint8Array): string {
  if (startsWith(bytes, [0xef, 0xbb, 0xbf])) return new TextDecoder("utf-8").decode(bytes);
  if (startsWith(bytes, [0xff, 0xfe])) return new TextDecoder("utf-16le").decode(bytes);
  if (startsWith(bytes, [0xfe, 0xff])) return new TextDecoder("utf-16be").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/**
 * The text a person sees in the cell. Long integers in "General" format would be shown as
 * 1.23457E+11 by Excel's formatter, which destroys numeric serials, so those keep their full digits.
 */
function cellText(cell: CellObject | undefined): string {
  if (!cell || cell.v === undefined || cell.v === null) return "";
  if (cell.t === "n" && typeof cell.v === "number" && Number.isInteger(cell.v) && (!cell.w || /e\+/i.test(cell.w))) {
    return String(cell.v);
  }
  const text = cell.w ?? String(cell.v);
  return text.replace(/\u00a0/g, " ").trim();
}

function toRawSheet(name: string, sheet: WorkSheet): RawSheet {
  const ref = sheet["!ref"];
  if (!ref) return { name, rows: [], rowOffset: 0, truncatedRows: 0 };
  const range = XLSX.utils.decode_range(ref);
  const lastRow = Math.min(range.e.r, range.s.r + MAX_ROWS_PER_SHEET - 1);
  const width = range.e.c + 1;
  const rows: string[][] = [];
  for (let r = range.s.r; r <= lastRow; r++) {
    const row: string[] = [];
    for (let c = 0; c < width; c++) {
      row.push(cellText(sheet[XLSX.utils.encode_cell({ r, c })] as CellObject | undefined));
    }
    rows.push(row);
  }

  // SheetJS stores a merged value only in the top-left cell; spread it so every column sees it.
  for (const merge of sheet["!merges"] ?? []) {
    const value = rows[merge.s.r - range.s.r]?.[merge.s.c] ?? "";
    for (let r = merge.s.r; r <= Math.min(merge.e.r, lastRow); r++) {
      for (let c = merge.s.c; c <= merge.e.c; c++) {
        const row = rows[r - range.s.r];
        if (row && row[c] === "") row[c] = value;
      }
    }
  }

  // Drop trailing columns that are empty everywhere.
  let usedWidth = width;
  while (usedWidth > 0 && rows.every((row) => row[usedWidth - 1] === "")) usedWidth--;
  return {
    name,
    rows: rows.map((row) => row.slice(0, usedWidth)),
    rowOffset: range.s.r,
    truncatedRows: range.e.r - lastRow,
  };
}

/** Parse an uploaded file into string grids, one per sheet. Throws WorkbookReadError with a user-facing message. */
export function readWorkbook(data: ArrayBuffer, fileName: string): RawSheet[] {
  const extension = extensionOf(fileName);
  if (!(ACCEPTED_EXTENSIONS as readonly string[]).includes(extension)) {
    throw new WorkbookReadError(
      `"${fileName}" is not a supported spreadsheet. Upload ${ACCEPTED_EXTENSIONS.join(", ")}.`,
      "unsupported",
    );
  }
  if (data.byteLength === 0) {
    throw new WorkbookReadError(`"${fileName}" is empty (0 bytes).`, "empty");
  }

  const bytes = new Uint8Array(data);
  let workbook: XLSX.WorkBook;
  try {
    // raw: true keeps CSV text as typed — no US-date guessing, no "000123" → 123.
    workbook =
      TEXT_EXTENSIONS.has(extension) && !isBinaryContainer(bytes)
        ? XLSX.read(decodeText(bytes), { type: "string", raw: true, cellDates: false })
        : XLSX.read(bytes, { type: "array", raw: TEXT_EXTENSIONS.has(extension), cellDates: false });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new WorkbookReadError(
      `"${fileName}" could not be read. It may be corrupted, password-protected or not really a ${extension} file. (${detail})`,
      "unreadable",
    );
  }

  const sheets = workbook.SheetNames.map((name, index) => {
    const sheet = toRawSheet(name, workbook.Sheets[name]);
    // 1 = hidden, 2 = very hidden; 0 or no flag = visible.
    const hiddenFlag = workbook.Workbook?.Sheets?.[index]?.Hidden;
    return hiddenFlag === 1 || hiddenFlag === 2 ? { ...sheet, hidden: true } : sheet;
  });
  if (sheets.every((sheet) => sheet.rows.every((row) => row.every((cell) => cell === "")))) {
    throw new WorkbookReadError(`"${fileName}" has no data in any sheet.`, "empty");
  }
  return sheets;
}
