export const CORE_FIELDS = [
  "assetType",
  "manufacturer",
  "model",
  "serial",
  "cpu",
  "ram",
  "storage",
  "screen",
] as const;

export const EXTRA_FIELDS = [
  "assetTag",
  "hostname",
  "assignedTo",
  "location",
  "department",
  "purchaseDate",
  "notes",
  "status",
] as const;

export type CoreField = (typeof CORE_FIELDS)[number];
export type ExtraField = (typeof EXTRA_FIELDS)[number];

/** What a source column is used for. `description` = free text parsed for several fields. */
export type ColumnRole = CoreField | ExtraField | "description" | "ignore";

export const ASSET_TYPES = [
  "laptop",
  "desktop",
  "workstation",
  "server",
  "tablet",
  "storage",
  "monitor",
  "peripheral",
  "network",
  "phone",
  "other",
] as const;
export type AssetType = (typeof ASSET_TYPES)[number];

export type ValueSource = "column" | "parsed" | "inferred";

export interface FieldValue<T> {
  value: T;
  /** The source text the value came from, shown to the user for review. */
  raw: string;
  /** 0..1 */
  confidence: number;
  source: ValueSource;
}

export type StorageMedia = "SSD" | "NVMe" | "HDD" | "SAS" | "eMMC";

export interface StorageInfo {
  totalGb: number;
  media: StorageMedia | null;
  /** Human-readable summary, e.g. "4 × 1.92 TB SSD". */
  text: string;
}

export interface ParsedValue<T> {
  value: T;
  confidence: number;
}

export type WarningCode =
  | "not-a-computer"
  | "type-unknown"
  | "missing-serial"
  | "duplicate-serial"
  | "low-confidence";

export interface AssetWarning {
  code: WarningCode;
  message: string;
}

export interface Asset {
  id: string;
  fileName: string;
  sheetName: string;
  /** 1-based row number as shown in the spreadsheet application. */
  rowNumber: number;
  assetType: FieldValue<AssetType> | null;
  manufacturer: FieldValue<string> | null;
  model: FieldValue<string> | null;
  serial: FieldValue<string> | null;
  cpu: FieldValue<string> | null;
  ramGb: FieldValue<number> | null;
  storage: FieldValue<StorageInfo> | null;
  screenInches: FieldValue<number> | null;
  extras: Partial<Record<ExtraField, string>>;
  /** true = computer, false = clearly not (monitor, keyboard…), null = cannot tell. */
  isComputer: boolean | null;
  warnings: AssetWarning[];
}

export interface RawSheet {
  name: string;
  /** Cell text, trimmed. Every row padded to the same width. */
  rows: string[][];
  /** Index of the sheet's first row in the original file (0-based), for row numbers. */
  rowOffset: number;
  /** Rows beyond the read limit that were not loaded. */
  truncatedRows: number;
  /** Hidden or very hidden in the workbook (.xlsx/.xls only; SheetJS reports nothing for .ods). */
  hidden?: boolean;
}

export interface TableLocation {
  /** 0-based index into RawSheet.rows, or null when the table has no header row. */
  headerRow: number | null;
  firstDataRow: number;
  /** Exclusive. */
  endRow: number;
}

export interface ColumnMapping {
  columnIndex: number;
  header: string;
  role: ColumnRole;
  confidence: number;
  /** Short human-readable reason for the guess. */
  reason: string;
  samples: string[];
  /** Set when the column has values but none of them are read. */
  unread?: { kind: "role-taken"; role: Exclude<ColumnRole, "ignore"> } | { kind: "bare-number" };
}

export interface SkippedRow {
  rowNumber: number;
  reason: string;
}

export interface TableResult {
  /** Stable key for UI state: `${fileName}::${sheetName}::${tableIndex}`. */
  key: string;
  fileName: string;
  sheetName: string;
  tableIndex: number;
  location: TableLocation;
  mapping: ColumnMapping[];
  assets: Asset[];
  skippedRows: SkippedRow[];
}
