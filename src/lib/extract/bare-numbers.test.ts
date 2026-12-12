import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";
import { extractWorkbook } from "./extract";
import { overrideMapping } from "./map-columns";
import { processFile, remapTable } from "./process-file";
import { sheetOf } from "./test-helpers";
import type { ColumnMapping, TableResult } from "./types";

const BARE_NUMBER_REASON = "numbers without a unit: choose RAM, storage or screen size";

function extractRows(rows: string[][]): TableResult {
  const { tables } = extractWorkbook("numbers.csv", [sheetOf(rows)]);
  if (tables.length !== 1) throw new Error(`expected one table, got ${tables.length}`);
  return tables[0];
}

function onlyTable(result: ReturnType<typeof processFile>): TableResult {
  if (result.status !== "ok" || result.tables.length !== 1) throw new Error("expected one table");
  return result.tables[0];
}

function csvBuffer(text: string): ArrayBuffer {
  return new TextEncoder().encode(text).buffer as ArrayBuffer;
}

function xlsxBuffer(rows: Array<Array<string | number>>): ArrayBuffer {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), "Export");
  return XLSX.write(workbook, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
}

function expectBareNumber(entry: ColumnMapping) {
  expect(entry).toMatchObject({ role: "ignore", reason: BARE_NUMBER_REASON, unread: { kind: "bare-number" } });
}

function noSizeValues(table: TableResult) {
  for (const asset of table.assets) {
    expect(asset.ramGb).toBeNull();
    expect(asset.storage).toBeNull();
    expect(asset.screenInches).toBeNull();
  }
}

describe("columns of bare numbers", () => {
  it("asks instead of guessing for an unknown header holding 14", () => {
    const table = extractRows([
      ["Serial", "Size"],
      ["ABC123X", "14"],
      ["DEF456Y", "14"],
    ]);
    expectBareNumber(table.mapping[1]);
    noSizeValues(table);
  });

  it("asks for a headerless number column, from CSV text and from numeric xlsx cells", () => {
    const rows = [
      ["Dell", "7HKQ2M3", 16],
      ["Lenovo", "PF3XA9B1", 8],
      ["HP", "5CG1234XYZ", 32],
    ];
    const csv = onlyTable(processFile("headerless.csv", csvBuffer(rows.map((row) => row.join(",")).join("\n"))));
    const xlsx = onlyTable(processFile("headerless.xlsx", xlsxBuffer(rows)));
    for (const table of [csv, xlsx]) {
      expect(table.location.headerRow).toBeNull();
      expect(table.mapping.map((entry) => entry.role)).toEqual(["manufacturer", "serial", "ignore"]);
      expectBareNumber(table.mapping[2]);
      expect(table.assets).toHaveLength(3);
      noSizeValues(table);
    }
  });

  it("asks for decimal sizes under an unknown header", () => {
    const table = extractRows([
      ["Serial", "Wert"],
      ["ABC123X", "14"],
      ["DEF456Y", "15.6"],
      ["GHI789Z", "13,3"],
    ]);
    expectBareNumber(table.mapping[1]);
  });

  it("still reads a column where some values carry a unit", () => {
    const table = extractRows([
      ["Dell", "7HKQ2M3", "16 GB"],
      ["Lenovo", "PF3XA9B1", "8"],
      ["HP", "5CG1234XYZ", "32GB"],
    ]);
    expect(table.mapping[2].role).toBe("ram");
    expect(table.mapping[2].unread).toBeUndefined();
    expect(table.assets.map((asset) => asset.ramGb?.value)).toEqual([16, 8, 32]);
  });

  it("ignores placeholders when deciding a column is all bare numbers", () => {
    const table = extractRows([
      ["Dell", "7HKQ2M3", "16"],
      ["Lenovo", "PF3XA9B1", "N/A"],
      ["HP", "5CG1234XYZ", "-"],
      ["Acer", "NXA1B2C3D4", ""],
    ]);
    expect(table.location.headerRow).toBeNull();
    expectBareNumber(table.mapping[2]);
    noSizeValues(table);
  });

  it("reads bare numbers under a recognised header as before", () => {
    const table = extractRows([
      ["Serial", "Screen", "Disk", "Memroy (MB)"],
      ["ABC123X", "14", "512", "16384"],
      ["DEF456Y", "14", "512", "16384"],
    ]);
    expect(table.mapping.map((entry) => [entry.role, entry.unread])).toEqual([
      ["serial", undefined],
      ["screen", undefined],
      ["storage", undefined],
      ["ram", undefined],
    ]);
    const [asset] = table.assets;
    expect(asset.screenInches?.value).toBe(14);
    expect(asset.storage?.value.totalGb).toBe(512);
    expect(asset.ramGb?.value).toBe(16);
  });

  it("flags only the columns that would have won a size field, and keeps that field unused", () => {
    const table = extractRows([
      ["Serial", "Year", "Qty", "Price"],
      ["ABC123X", "2021", "1", "1299"],
      ["DEF456Y", "2022", "2", "1299"],
    ]);
    const [, year, qty, price] = table.mapping;
    expectBareNumber(year);
    expectBareNumber(qty);
    expect(price).toMatchObject({ role: "ignore", reason: "no field matched" });
    expect(price.unread).toBeUndefined();
    noSizeValues(table);
  });

  it("leaves a digits-only serial column alone", () => {
    const table = extractRows([
      ["Dell", "Latitude 5420", "00012345"],
      ["Dell", "Latitude 5420", "00012346"],
      ["Dell", "Latitude 5420", "00012347"],
    ]);
    expect(table.mapping[2]).toMatchObject({ role: "serial", confidence: 0.7 });
    expect(table.mapping[2].unread).toBeUndefined();
  });

  it("reads French storage units in a headerless column as storage", () => {
    const table = extractRows([
      ["7HKQ2M3", "512 Go SSD"],
      ["PF3XA9B1", "1 To"],
      ["5CG1234XYZ", "256 Go"],
    ]);
    expect(table.mapping.map((entry) => entry.role)).toEqual(["serial", "storage"]);
  });

  it("does not read a range as RAM or storage", () => {
    const table = extractRows([
      ["7HKQ2M3", "8 to 16 GB"],
      ["PF3XA9B1", "4 to 8 GB"],
    ]);
    expect(["ram", "storage"]).not.toContain(table.mapping[1].role);
  });

  it.each([
    ["Garantie", "36 mo", "24 mo"],
    ["Garantie", "36 mois", "24 mois"],
    ["Warranty", "36 months", "12 months"],
  ])("does not read a %s of %s as RAM or storage", (header, first, second) => {
    const table = extractRows([
      ["Serial", header],
      ["ABC123X", first],
      ["DEF456Y", second],
    ]);
    expect(["ram", "storage"]).not.toContain(table.mapping[1].role);
    for (const asset of table.assets) expect(asset.ramGb).toBeNull();
  });

  it("reads the column once the user chooses a field for it", () => {
    const file = processFile("size.csv", csvBuffer("Serial,Size\nABC123X,14\nDEF456Y,14\n"));
    if (file.status !== "ok") throw new Error("expected ok");
    const [table] = file.tables;
    const corrected = overrideMapping(table.mapping, 1, "screen");
    expect(corrected[1]).toMatchObject({ role: "screen", confidence: 1, reason: "set by you" });
    expect(corrected[1].unread).toBeUndefined();

    const remapped = remapTable(file, table.key, 1, "screen").tables[0];
    expect(remapped.mapping[1].unread).toBeUndefined();
    expect(remapped.assets.map((asset) => asset.screenInches?.value)).toEqual([14, 14]);
  });
});
