import type {
  Asset,
  AssetType,
  ColumnMapping,
  ExtraField,
  FieldValue,
  ParsedValue,
  RawSheet,
  SkippedRow,
  TableLocation,
  TableResult,
} from "./types";
import { ASSET_TYPES } from "./types";
import { headerTexts, locateTables } from "./locate-table";
import { mapColumns } from "./map-columns";
import { cleanText, foldAccents, isNullish, parseRam, parseScreen, parseStorage, unitHintFromHeader } from "./normalise";
import { parseSpecs, type ParsedSpecs } from "./parse-specs";
import { canonicalBrand, findFamily, findTypeWord, isComputerType, localTypeName } from "./vocabulary";

const TOTAL_ROW = /^(grand\s+)?(total|sum|subtotal|count|totals)\b/i;

/**
 * Value confidence, softened by how sure we are about the column it came from:
 * a perfect value in a 0.6-confidence column scores 0.8, not 0.6.
 */
function fieldValue<T>(parsed: ParsedValue<T>, raw: string, columnConfidence: number, source: FieldValue<T>["source"]) {
  const weight = 0.5 + 0.5 * columnConfidence;
  return {
    value: parsed.value,
    raw,
    confidence: Math.round(Math.min(1, parsed.confidence * weight) * 100) / 100,
    source,
  } satisfies FieldValue<T>;
}

function classifyTypeCell(raw: string): ParsedValue<AssetType> {
  const text = raw.trim().toLowerCase();
  const exact = ASSET_TYPES.find((type) => type === text);
  if (exact) return { value: exact, confidence: 1 };
  const local = localTypeName(foldAccents(raw.trim()));
  if (local) return { value: local, confidence: 1 };
  const word = findTypeWord(raw);
  if (word) return { value: word.type, confidence: 0.95 };
  return { value: "other", confidence: 0.4 };
}

type Draft = Omit<Asset, "id" | "isComputer" | "warnings">;

/** Fill a field only when the row has nothing better for it. Explicit columns always win over parsed text. */
function fillFromSpecs(draft: Draft, specs: ParsedSpecs, raw: string, weight: number) {
  if (!draft.manufacturer && specs.manufacturer) draft.manufacturer = fieldValue(specs.manufacturer, raw, weight, "parsed");
  if (!draft.cpu && specs.cpu) draft.cpu = fieldValue(specs.cpu, raw, weight, "parsed");
  if (!draft.ramGb && specs.ramGb) draft.ramGb = fieldValue(specs.ramGb, raw, weight, "parsed");
  if (!draft.storage && specs.storage) draft.storage = fieldValue(specs.storage, raw, weight, "parsed");
  if (!draft.screenInches && specs.screenInches) {
    draft.screenInches = fieldValue(specs.screenInches, raw, weight, "parsed");
  }
  if (!draft.assetType && specs.type) draft.assetType = fieldValue(specs.type, raw, weight, "parsed");
}

function hasMemoryOrStorage(specs: ParsedSpecs): boolean {
  return Boolean(specs.ramGb || specs.storage);
}

function applyColumn(draft: Draft, entry: ColumnMapping, raw: string) {
  const text = cleanText(raw);
  if (isNullish(text)) return;
  const weight = entry.confidence;
  const unit = unitHintFromHeader(entry.header);
  switch (entry.role) {
    case "assetType": {
      draft.assetType = fieldValue(classifyTypeCell(text), text, weight, "column");
      return;
    }
    case "manufacturer": {
      const canonical = canonicalBrand(text);
      draft.manufacturer = fieldValue({ value: canonical ?? text, confidence: canonical ? 1 : 0.8 }, text, weight, "column");
      return;
    }
    case "model": {
      // A model cell sometimes carries the whole spec ("Dell Lat 5420 i7 16GB"): then keep only the model part.
      // "MacBook Air M2" or "iMac 24-inch" are model names as written and stay whole.
      const specs = parseSpecs(text);
      const startsWithBrand = canonicalBrand(text.split(" ")[0]) !== null;
      const isCrammed = startsWithBrand || hasMemoryOrStorage(specs);
      draft.model =
        isCrammed && specs.model
          ? fieldValue(specs.model, text, weight, "parsed")
          : fieldValue({ value: text, confidence: 1 }, text, weight, "column");
      fillFromSpecs(draft, specs, text, weight);
      return;
    }
    case "serial":
      draft.serial = fieldValue({ value: text, confidence: /\s/.test(text) ? 0.6 : 1 }, text, weight, "column");
      return;
    case "cpu":
      draft.cpu = fieldValue({ value: text, confidence: 1 }, text, weight, "column");
      return;
    case "ram": {
      const ram = parseRam(text, unit);
      if (ram) draft.ramGb = fieldValue(ram, text, weight, "column");
      return;
    }
    case "storage": {
      const storage = parseStorage(text, unit);
      if (storage) draft.storage = fieldValue(storage, text, weight, "column");
      return;
    }
    case "screen": {
      const screen = parseScreen(text, unit);
      if (screen) draft.screenInches = fieldValue(screen, text, weight, "column");
      return;
    }
    case "description":
      // Applied after all explicit columns, see buildDraft.
      return;
    case "ignore":
      return;
    default: {
      const extra: ExtraField = entry.role;
      draft.extras[extra] = draft.extras[extra] ? `${draft.extras[extra]}; ${text}` : text;
    }
  }
}

function buildDraft(row: string[], mapping: ColumnMapping[], base: Pick<Draft, "fileName" | "sheetName" | "rowNumber">) {
  const draft: Draft = {
    ...base,
    assetType: null,
    manufacturer: null,
    model: null,
    serial: null,
    cpu: null,
    ramGb: null,
    storage: null,
    screenInches: null,
    extras: {},
  };
  for (const entry of mapping) applyColumn(draft, entry, row[entry.columnIndex] ?? "");

  for (const entry of mapping.filter((m) => m.role === "description")) {
    const text = cleanText(row[entry.columnIndex] ?? "");
    if (isNullish(text)) continue;
    const specs = parseSpecs(text);
    if (!draft.model && specs.model) draft.model = fieldValue(specs.model, text, entry.confidence, "parsed");
    fillFromSpecs(draft, specs, text, entry.confidence);
  }

  // Last resort: infer from the model name ("OptiPlex" → Dell desktop).
  const modelText = draft.model?.raw ?? "";
  const family = modelText ? findFamily(modelText) : null;
  if (family && !draft.manufacturer && family.manufacturer) {
    draft.manufacturer = { value: family.manufacturer, raw: modelText, confidence: 0.6, source: "inferred" };
  }
  if (!draft.assetType && modelText) {
    const word = findTypeWord(modelText);
    const type = word && !(word.type === "desktop" && family) ? word.type : family?.type;
    if (type) draft.assetType = { value: type, raw: modelText, confidence: 0.6, source: "inferred" };
  }
  return draft;
}

function skipReason(row: string[], mapping: ColumnMapping[], header: string[]): string | null {
  const filled = row.filter((cell) => cell !== "");
  if (filled.length === 0) return "empty row";
  if (TOTAL_ROW.test(filled[0])) return `summary row ("${filled[0]}")`;
  const normalisedHeader = header.map((cell) => cell.toLowerCase());
  if (header.some(Boolean) && row.every((cell, i) => cell.toLowerCase() === (normalisedHeader[i] ?? ""))) {
    return "repeated header row";
  }
  const usedColumns = mapping.filter((entry) => entry.role !== "ignore").map((entry) => entry.columnIndex);
  const usedFilled = usedColumns.filter((column) => row[column] && !isNullish(row[column])).length;
  if (usedFilled === 0) return "no mapped values";
  // One value, possibly repeated across a merged range.
  if (new Set(filled).size === 1 && usedColumns.length >= 3) return `section or note row ("${filled[0]}")`;
  return null;
}

function isEmptyAsset(draft: Draft): boolean {
  return !draft.assetType && !draft.manufacturer && !draft.model && !draft.serial && !draft.cpu && !draft.ramGb;
}

/** Turn the rows of one located table into assets, using the given column mapping. */
export function extractTable(
  sheet: RawSheet,
  location: TableLocation,
  mapping: ColumnMapping[],
  fileName: string,
): { assets: Asset[]; skippedRows: SkippedRow[] } {
  const assets: Asset[] = [];
  const skippedRows: SkippedRow[] = [];
  const header = headerTexts(sheet, location);
  for (let index = location.firstDataRow; index < location.endRow; index++) {
    const row = sheet.rows[index];
    const rowNumber = sheet.rowOffset + index + 1;
    const reason = skipReason(row, mapping, header);
    if (reason) {
      if (reason !== "empty row") skippedRows.push({ rowNumber, reason });
      continue;
    }
    const draft = buildDraft(row, mapping, { fileName, sheetName: sheet.name, rowNumber });
    if (isEmptyAsset(draft)) {
      skippedRows.push({ rowNumber, reason: "no asset fields found" });
      continue;
    }
    assets.push({
      ...draft,
      id: `${fileName}::${sheet.name}::${rowNumber}`,
      isComputer: isComputerType(draft.assetType?.value ?? null),
      warnings: [],
    });
  }
  return { assets, skippedRows };
}

export function tableKey(fileName: string, sheetName: string, tableIndex: number): string {
  return `${fileName}::${sheetName}::${tableIndex}`;
}

export interface SheetIssue {
  fileName: string;
  sheetName: string;
  kind: "empty" | "no-table" | "key-value" | "truncated";
  message: string;
}

/** Locate, map and extract every table of every sheet. Sheets that can't be read become issues, not errors. */
export function extractWorkbook(fileName: string, sheets: RawSheet[]): { tables: TableResult[]; issues: SheetIssue[] } {
  const tables: TableResult[] = [];
  const issues: SheetIssue[] = [];
  for (const sheet of sheets) {
    if (sheet.truncatedRows > 0) {
      issues.push({
        fileName,
        sheetName: sheet.name,
        kind: "truncated",
        message: `Only the first ${sheet.rows.length.toLocaleString("en")} rows were read; ${sheet.truncatedRows.toLocaleString("en")} more were left out.`,
      });
    }
    const located = locateTables(sheet);
    if (located.kind === "empty") {
      issues.push({ fileName, sheetName: sheet.name, kind: "empty", message: "Sheet is empty." });
      continue;
    }
    if (located.kind === "no-table") {
      issues.push({
        fileName,
        sheetName: sheet.name,
        kind: "no-table",
        message: "No table found: no row has more than one filled cell (only titles or notes).",
      });
      continue;
    }
    if (located.kind === "key-value") {
      issues.push({
        fileName,
        sheetName: sheet.name,
        kind: "key-value",
        message:
          "This sheet lists one asset as label/value pairs going down the page. Only tables with one asset per row are supported.",
      });
      continue;
    }
    located.tables.forEach((location, tableIndex) => {
      const mapping = mapColumns(sheet, location);
      const { assets, skippedRows } = extractTable(sheet, location, mapping, fileName);
      // Kept even with no assets: the mapping editor is how the user rescues a table we could not read.
      tables.push({
        key: tableKey(fileName, sheet.name, tableIndex),
        fileName,
        sheetName: sheet.name,
        tableIndex,
        location,
        mapping,
        assets,
        skippedRows,
      });
    });
  }
  return { tables, issues };
}
