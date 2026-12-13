import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";
import { toCsv } from "./export";
import { extractWorkbook } from "./extract";
import { locateTables } from "./locate-table";
import { parseRam, parseScreen, unitHintFromHeader } from "./normalise";
import { parseSpecs } from "./parse-specs";
import { MAX_ROWS_PER_SHEET, readWorkbook } from "./read-workbook";
import { sheetOf } from "./test-helpers";
import type { Asset } from "./types";
import { findTypeWord } from "./vocabulary";

function xlsxBuffer(rows: Array<Array<string | number>>, formats: Record<string, string> = {}): ArrayBuffer {
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  for (const [address, format] of Object.entries(formats)) sheet[address].z = format;
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Export");
  return XLSX.write(workbook, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
}

describe("files the samples don't cover", () => {
  it("reads a wide management-tool export where most columns are unrelated", () => {
    const header = ["Device name", "Managed by", "Ownership", "Compliance", "OS", "OS version", "Last check-in",
      "Primary user UPN", "Manufacturer", "Model", "Serial number", "Total storage", "Free storage", "Phone number",
      "WiFiIPv4Address", "IMEI", "Enrolled date", "Join type", "Encrypted", "Supervised"];
    const row = ["LT-0042", "Intune", "Corporate", "Compliant", "Windows", "10.0.22631", "2026-12-01", "j.doe",
      "Dell Inc.", "Latitude 7440", "7XK2M31", "476 GB", "210 GB", "", "10.0.0.5", "", "2025-02-01", "Entra", "Yes", "No"];
    const { tables } = extractWorkbook("intune.csv", [sheetOf([header, row])]);
    expect(tables[0].location.headerRow).toBe(0);
    const [asset] = tables[0].assets;
    expect(asset.serial?.value).toBe("7XK2M31");
    expect(asset.manufacturer?.value).toBe("Dell");
    expect(asset.model?.value).toBe("Latitude 7440");
    expect(asset.storage?.value.totalGb).toBe(476);
    expect(tables[0].assets.map((candidate) => candidate.serial?.value)).not.toContain("10.0.0.5");
    const unread = tables[0].mapping.filter((entry) => entry.unread);
    expect(unread.map((entry) => [entry.header, entry.reason])).toEqual([
      ["Free storage", `"Storage" already comes from column L ("Total storage"); values here were not read`],
    ]);
  });

  it("keeps the whole number when Excel shows a thousands separator", () => {
    const buffer = xlsxBuffer(
      [
        ["Serial", "Memory (MB)", "Disk (GB)"],
        ["ABC123X", 16384, 1000],
      ],
      { B2: "#,##0", C2: "#,##0" },
    );
    const { tables } = extractWorkbook("formatted.xlsx", readWorkbook(buffer, "formatted.xlsx"));
    const [asset] = tables[0].assets;
    expect(asset.ramGb?.value).toBe(16);
    expect(asset.storage?.value.totalGb).toBe(1000);
  });

  it("reads grouping commas typed as text", () => {
    expect(parseRam("16,384", "mb")?.value).toBe(16);
    expect(parseRam("1,5 TB")?.value).toBe(1536);
  });

  it("keeps a table whose columns it cannot map, so the user can map them", () => {
    const { tables, issues } = extractWorkbook("odd.csv", [
      sheetOf([
        ["Thing", "Who", "Where"],
        ["Widget A1", "Bob", "Room 2"],
      ]),
    ]);
    expect(issues).toEqual([]);
    expect(tables).toHaveLength(1);
    expect(tables[0].assets).toEqual([]);
    expect(tables[0].mapping.map((entry) => entry.header)).toEqual(["Thing", "Who", "Where"]);
  });

  it("locates the header of a 5,000-row sheet quickly", () => {
    const rows = [["Type", "Make", "Model", "Serial", "CPU", "RAM", "Storage", "Owner", "Site", "Notes"]];
    // Distinct names per row, as in a real "Owner" column: no cache can hide slow per-cell scoring.
    const name = (n: number) => n.toString(26).replace(/\d/g, (d) => "qrstuvwxyz"[Number(d)]);
    for (let i = 0; i < 5000; i++) {
      rows.push(["Laptop", "Dell", `Latitude ${5400 + (i % 50)}`, `SN${i}X`, "i5-1145G7", "16GB", "512GB SSD",
        `Pat ${name(i)}`, "Sydney office", `Note ${name(i + 7)}`]);
    }
    const started = performance.now();
    const located = locateTables(sheetOf(rows));
    expect(performance.now() - started).toBeLessThan(1500);
    expect(located).toEqual({ kind: "tables", tables: [{ headerRow: 0, firstDataRow: 1, endRow: 5001 }] });
  });

  it("says when a sheet was cut off at the row limit", () => {
    const rows: Array<Array<string | number>> = [["Serial", "RAM"]];
    for (let i = 0; i < MAX_ROWS_PER_SHEET + 4; i++) rows.push([`SN${i}X`, "8GB"]);
    const { issues } = extractWorkbook("big.xlsx", readWorkbook(xlsxBuffer(rows), "big.xlsx"));
    expect(issues).toEqual([expect.objectContaining({ kind: "truncated" })]);
  });
});

describe("free-text traps", () => {
  it("does not read a 5G modem as memory", () => {
    expect(parseSpecs("Microsoft Surface Pro 9 5G").ramGb).toBeNull();
  });

  it("does not count graphics memory as RAM or storage", () => {
    const specs = parseSpecs("Dell Precision 3660, i7-12700, 32GB, 1TB SSD, RTX A4000 16GB");
    expect(specs.ramGb?.value).toBe(32);
    expect(specs.storage?.value.text).toBe("1 TB SSD");
  });

  it("does not take the CPU maker as the computer's manufacturer", () => {
    const specs = parseSpecs("Intel Core i7-1165G7, 16GB, 512GB SSD");
    expect(specs.manufacturer).toBeNull();
    expect(specs.model).toBeNull();
    expect(specs.cpu?.value).toBe("Intel Core i7-1165G7");
  });

  it("picks the type word that comes first", () => {
    expect(findTypeWord("Dell WD19 dock for Latitude laptops")?.type).toBe("peripheral");
  });
});

describe("merged section rows in a workbook", () => {
  function withMergedRow(rows: string[][], mergedRow: number): ArrayBuffer {
    const sheet = XLSX.utils.aoa_to_sheet(rows);
    sheet["!merges"] = [{ s: { r: mergedRow, c: 0 }, e: { r: mergedRow, c: rows[0].length - 1 } }];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, "Fleet");
    return XLSX.write(workbook, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
  }
  const header = ["Model", "Serial", "RAM", "CPU", "Owner"];

  it("skips a label merged across the table that names a field, instead of starting a new table", () => {
    const data = withMergedRow([
      header,
      ["Latitude 5420", "AB12345", "16 GB", "i7-1185G7", "Ann"],
      ["Paris office"],
      ["EliteBook 840", "CD67890", "8 GB", "i5-1135G7", "Bob"],
      ["ThinkPad T14", "EF11111", "16 GB", "i5-1145G7", "Cy"],
    ], 2);
    const { tables } = extractWorkbook("fleet.xlsx", readWorkbook(data, "fleet.xlsx"));
    expect(tables).toHaveLength(1);
    expect(tables[0].assets.map((asset) => asset.serial?.value)).toEqual(["AB12345", "CD67890", "EF11111"]);
    expect(tables[0].skippedRows).toEqual([{ rowNumber: 3, reason: 'section or note row ("Paris office")' }]);
  });

  it("does not turn a merged label under the header into an asset", () => {
    const data = withMergedRow([
      header,
      ["Laptops"],
      ["Latitude 5420", "AB12345", "16 GB", "i7-1185G7", "Ann"],
      ["EliteBook 840", "CD67890", "8 GB", "i5-1135G7", "Bob"],
    ], 1);
    const { tables } = extractWorkbook("fleet.xlsx", readWorkbook(data, "fleet.xlsx"));
    expect(tables[0].assets.map((asset) => asset.serial?.value)).toEqual(["AB12345", "CD67890"]);
    expect(tables[0].skippedRows).toEqual([{ rowNumber: 2, reason: 'section or note row ("Laptops")' }]);
  });
});

describe("cell values", () => {
  it("reads RAM written as modules or with a memory type", () => {
    expect(parseRam("2 x 8GB")?.value).toBe(16);
    expect(parseRam("DDR4 16GB")?.value).toBe(16);
  });

  it("prefers a size unit over the word 'in' in headers", () => {
    expect(unitHintFromHeader("Storage (in TB)")).toBe("tb");
    expect(unitHintFromHeader("Screen (in)")).toBe("in");
  });

  it("does not read a resolution as a screen size", () => {
    expect(parseScreen("1920x1080")).toBeNull();
  });

  it("neutralises formula-like text that starts with a number", () => {
    const asset: Asset = {
      id: "x", fileName: "f", sheetName: "s", rowNumber: 2, assetType: null, manufacturer: null, model: null,
      serial: null, cpu: null, ramGb: null, storage: null, screenInches: null, isComputer: null, warnings: [],
      extras: { notes: "-2+3+cmd|' /C calc'!A0" },
    };
    expect(toCsv([asset])).toContain(`'-2+3+cmd|' /C calc'!A0`);
  });

  it("neutralises a formula hidden behind a leading tab or carriage return (sheet names are not trimmed)", () => {
    const asset: Asset = {
      id: "x", fileName: "f", sheetName: "\t=1+1", rowNumber: 2, assetType: null, manufacturer: null, model: null,
      serial: null, cpu: null, ramGb: null, storage: null, screenInches: null, isComputer: null, warnings: [],
      extras: { notes: "\r=1+1" },
    };
    const row = toCsv([asset]).split("\n")[1];
    expect(row).toContain("'\t=1+1");
    expect(row).toContain(`"'\r=1+1"`);
  });
});
