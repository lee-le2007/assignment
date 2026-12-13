import { describe, expect, it } from "vitest";
import { headerScore } from "./field-dictionary";
import { headerTexts, locateTables } from "./locate-table";
import { mapColumns, overrideMapping } from "./map-columns";
import { readWorkbook } from "./read-workbook";
import { fixtureBuffer, sheetOf } from "./test-helpers";
import type { ColumnMapping, RawSheet, TableLocation } from "./types";

function rolesOf(mapping: ColumnMapping[]): Record<string, string> {
  return Object.fromEntries(mapping.map((entry) => [entry.header || `#${entry.columnIndex}`, entry.role]));
}

function onlyTable(sheet: RawSheet): TableLocation {
  const located = locateTables(sheet);
  if (located.kind !== "tables" || located.tables.length !== 1) throw new Error(`expected one table, got ${located.kind}`);
  return located.tables[0];
}

describe("headerScore", () => {
  it("matches synonyms, abbreviations and typos", () => {
    expect(headerScore("S/N", "serial")).toBe(1);
    expect(headerScore("Serial #", "serial")).toBe(1);
    expect(headerScore("Service Tag", "serial")).toBe(1);
    expect(headerScore("RAM (GB)", "ram")).toBeGreaterThanOrEqual(0.85);
    expect(headerScore("Memroy", "ram")).toBeGreaterThan(0.5);
  });

  it("never reads an asset tag header as a serial", () => {
    expect(headerScore("Asset Tag", "serial")).toBe(0);
    expect(headerScore("Asset ID", "serial")).toBe(0);
    expect(headerScore("Service Tag", "assetTag")).toBe(0);
  });

  it("reads 'Asset Serial Number' as the serial, not the asset tag", () => {
    const sheet = sheetOf([
      ["Model", "Asset Serial Number"],
      ["Latitude 5420", "AB12345"],
    ]);
    expect(headerScore("Asset Serial Number", "serial")).toBeGreaterThanOrEqual(0.85);
    expect(rolesOf(mapColumns(sheet, onlyTable(sheet)))).toEqual({ Model: "model", "Asset Serial Number": "serial" });
  });

  it("does not read the type of a spec ('RAM Type', 'Disk Type') as the asset type", () => {
    for (const header of ["RAM Type", "Memory type", "Disk Type", "Storage type", "Drive type", "CPU type"]) {
      expect(headerScore(header, "assetType"), header).toBe(0);
    }
    expect(headerScore("Device Type", "assetType")).toBe(1);
  });
});

describe("locateTables", () => {
  const [assets, legacy] = readWorkbook(fixtureBuffer("sample_assets_1.xlsx"), "sample_assets_1.xlsx");

  it("finds the header below a title, an export line and a blank row", () => {
    expect(onlyTable(assets)).toEqual({ headerRow: 3, firstDataRow: 4, endRow: 21 });
  });

  it("finds the header under a note on the second sheet", () => {
    expect(onlyTable(legacy).headerRow).toBe(2);
  });

  it("does not take data rows mentioning field words as headers", () => {
    const sheet = sheetOf([
      ["Type", "Make", "Disk", "Team"],
      ["Workstation", "Lenovo", "2x 1TB SSD", "CAD team"],
      ["Laptop", "Dell", "512GB", "Jane"],
      ["Desktop", "HP", "256GB", "Reception"],
    ]);
    expect(onlyTable(sheet).headerRow).toBe(0);
  });

  it("detects key-value layouts instead of guessing", () => {
    const sheet = sheetOf([
      ["Serial:", "ABC123X"],
      ["Processor:", "i7-1185G7"],
      ["Memory:", "16GB"],
      ["Storage:", "512GB SSD"],
    ]);
    expect(locateTables(sheet).kind).toBe("key-value");
  });

  it("tells an empty sheet from one with only titles or notes", () => {
    expect(locateTables(sheetOf([["", ""], ["", ""]])).kind).toBe("empty");
    expect(locateTables(sheetOf([["IT asset register", ""], ["", ""], ["Updated monthly", ""]])).kind).toBe("no-table");
  });

  it("joins a merged group row with the header beneath it", () => {
    const sheet = sheetOf([
      ["", "Hardware", "Hardware", "Hardware"],
      ["Serial", "CPU", "RAM", "Disk"],
      ["ABC123X", "i5-1135G7", "16GB", "512GB SSD"],
    ]);
    expect(headerTexts(sheet, onlyTable(sheet))).toEqual(["Serial", "Hardware CPU", "Hardware RAM", "Hardware Disk"]);
  });
});

describe("mapColumns", () => {
  it("maps the synonym headers of sample 1", () => {
    const [assets] = readWorkbook(fixtureBuffer("sample_assets_1.xlsx"), "sample_assets_1.xlsx");
    expect(rolesOf(mapColumns(assets, onlyTable(assets)))).toEqual({
      "Device Type": "assetType",
      Make: "manufacturer",
      "Model Name": "model",
      "S/N": "serial",
      Processor: "cpu",
      Memory: "ram",
      "HDD/SSD": "storage",
      Display: "screen",
      "Assigned To": "assignedTo",
      Location: "location",
    });
  });

  it("maps an unseen layout: shuffled order, typos, units in headers, asset tag beside service tag", () => {
    const [sheet] = readWorkbook(fixtureBuffer("unseen_layout.csv"), "unseen_layout.csv");
    const mapping = mapColumns(sheet, onlyTable(sheet));
    expect(rolesOf(mapping)).toEqual({
      "Asset ID": "assetTag",
      "Service Tag": "serial",
      Mfr: "manufacturer",
      Device: "description",
      Proc: "cpu",
      "Memroy (MB)": "ram",
      Disk: "storage",
      "Monitor Size": "screen",
      Owner: "assignedTo",
    });
    expect(Math.min(...mapping.map((entry) => entry.confidence))).toBeGreaterThanOrEqual(0.5);
  });

  it("maps a headerless table from cell content alone", () => {
    const sheet = sheetOf([
      ["Dell", "7HKQ2M3", "Intel Core i7-1185G7", "16GB", "512GB SSD"],
      ["Lenovo", "PF3XA9B1", "i5-1245U", "8GB", "256GB NVMe"],
      ["HP", "5CG1234XYZ", "Xeon Silver 4210", "64 GB", "2 x 1TB SSD"],
    ]);
    const location = onlyTable(sheet);
    expect(location.headerRow).toBeNull();
    expect(mapColumns(sheet, location).map((entry) => entry.role)).toEqual([
      "manufacturer",
      "serial",
      "cpu",
      "ram",
      "storage",
    ]);
  });
});

describe("overrideMapping", () => {
  it("moves a single-valued role off the column that had it", () => {
    const mapping: ColumnMapping[] = [
      { columnIndex: 0, header: "A", role: "serial", confidence: 0.6, reason: "", samples: [] },
      { columnIndex: 1, header: "B", role: "ignore", confidence: 0, reason: "", samples: [] },
    ];
    const updated = overrideMapping(mapping, 1, "serial");
    expect(updated.map((entry) => entry.role)).toEqual(["ignore", "serial"]);
    expect(updated[1].confidence).toBe(1);
  });
});
