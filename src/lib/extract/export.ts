import { EXTRA_FIELDS, type Asset, type ExtraField } from "./types";

export interface CleanAsset {
  file: string;
  sheet: string;
  row: number;
  assetType: string | null;
  isComputer: boolean | null;
  manufacturer: string | null;
  model: string | null;
  serial: string | null;
  cpu: string | null;
  ramGb: number | null;
  storageGb: number | null;
  storageMedia: string | null;
  storage: string | null;
  screenInches: number | null;
  assetTag: string | null;
  hostname: string | null;
  assignedTo: string | null;
  location: string | null;
  department: string | null;
  purchaseDate: string | null;
  notes: string | null;
  status: string | null;
  warnings: string;
}

export function toCleanAsset(asset: Asset): CleanAsset {
  const extra = (field: ExtraField) => asset.extras[field] ?? null;
  return {
    file: asset.fileName,
    sheet: asset.sheetName,
    row: asset.rowNumber,
    assetType: asset.assetType?.value ?? null,
    isComputer: asset.isComputer,
    manufacturer: asset.manufacturer?.value ?? null,
    model: asset.model?.value ?? null,
    serial: asset.serial?.value ?? null,
    cpu: asset.cpu?.value ?? null,
    ramGb: asset.ramGb?.value ?? null,
    storageGb: asset.storage?.value.totalGb ?? null,
    storageMedia: asset.storage?.value.media ?? null,
    storage: asset.storage?.value.text ?? null,
    screenInches: asset.screenInches?.value ?? null,
    assetTag: extra("assetTag"),
    hostname: extra("hostname"),
    assignedTo: extra("assignedTo"),
    location: extra("location"),
    department: extra("department"),
    purchaseDate: extra("purchaseDate"),
    notes: extra("notes"),
    status: extra("status"),
    warnings: asset.warnings.map((warning) => warning.message).join(" "),
  };
}

/** Extra fields that hold a value in at least one asset, in export order: the table shows a column for each. */
export function extraFieldsInUse(assets: Asset[]): ExtraField[] {
  return EXTRA_FIELDS.filter((field) => assets.some((asset) => asset.extras[field]));
}

function csvCell(value: string | number | boolean | null): string {
  if (value === null) return "";
  const text = String(value);
  // Quote when needed; prefix formula-looking text so Excel doesn't execute it.
  const safe = /^[=+\-@\t\r]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

const CSV_COLUMNS: Array<keyof CleanAsset> = [
  "file", "sheet", "row", "assetType", "isComputer", "manufacturer", "model", "serial", "cpu", "ramGb", "storageGb",
  "storageMedia", "storage", "screenInches", "assetTag", "hostname", "assignedTo", "location", "department",
  "purchaseDate", "notes", "status", "warnings",
];

export function toCsv(assets: Asset[]): string {
  const rows = assets.map(toCleanAsset);
  const lines = [CSV_COLUMNS.join(","), ...rows.map((row) => CSV_COLUMNS.map((column) => csvCell(row[column])).join(","))];
  return `${lines.join("\r\n")}\r\n`;
}

export function toJson(assets: Asset[]): string {
  return JSON.stringify(assets.map(toCleanAsset), null, 2);
}
