import { extractTable, extractWorkbook, type SheetIssue } from "./extract";
import { overrideMapping } from "./map-columns";
import { readWorkbook, WorkbookReadError } from "./read-workbook";
import type { ColumnRole, RawSheet, TableResult } from "./types";

export type FileResult =
  | { status: "ok"; fileName: string; sheets: RawSheet[]; tables: TableResult[]; issues: SheetIssue[] }
  | { status: "error"; fileName: string; message: string };

/** Read and extract one uploaded file. Never throws: failures become a FileResult the UI can show. */
export function processFile(fileName: string, data: ArrayBuffer): FileResult {
  try {
    const sheets = readWorkbook(data, fileName);
    const { tables, issues } = extractWorkbook(fileName, sheets);
    return { status: "ok", fileName, sheets, tables, issues };
  } catch (error) {
    if (error instanceof WorkbookReadError) return { status: "error", fileName, message: error.message };
    const detail = error instanceof Error ? error.message : String(error);
    return { status: "error", fileName, message: `Something went wrong while processing "${fileName}": ${detail}` };
  }
}

/** Apply a user's column correction and re-extract that table only. */
export function remapTable(file: Extract<FileResult, { status: "ok" }>, tableKey: string, column: number, role: ColumnRole) {
  const tables = file.tables.map((table) => {
    if (table.key !== tableKey) return table;
    const sheet = file.sheets.find((candidate) => candidate.name === table.sheetName);
    if (!sheet) return table;
    const mapping = overrideMapping(table.mapping, column, role);
    return { ...table, mapping, ...extractTable(sheet, table.location, mapping, file.fileName) };
  });
  return { ...file, tables };
}
