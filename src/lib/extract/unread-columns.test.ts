import { describe, expect, it } from "vitest";
import { extractWorkbook } from "./extract";
import { countUnread, overrideMapping } from "./map-columns";
import { readWorkbook } from "./read-workbook";
import { fixtureBuffer, sheetOf } from "./test-helpers";
import type { TableResult } from "./types";

function extractRows(rows: string[][]): TableResult {
  const { tables } = extractWorkbook("unread.csv", [sheetOf(rows)]);
  if (tables.length !== 1) throw new Error(`expected one table, got ${tables.length}`);
  return tables[0];
}

const DUPLICATE_SERIAL = [
  ["Serial", "Serial", "Model"],
  ["AA0001", "BB0001", "Latitude 5440"],
];
const TAKEN_SERIAL_REASON = `"Serial number" already comes from column A ("Serial"); values here were not read`;

const SIDE_BY_SIDE_HEADER = ["Model", "Serial", "RAM", "", "", "Model", "Serial", "RAM"];

describe("columns that lose a field to another column", () => {
  it("flags a second Serial column instead of dropping it", () => {
    const { mapping, assets } = extractRows(DUPLICATE_SERIAL);
    expect(mapping[0].role).toBe("serial");
    expect(mapping[1]).toMatchObject({
      role: "ignore",
      reason: TAKEN_SERIAL_REASON,
      unread: { kind: "role-taken", role: "serial" },
    });
    expect(countUnread(mapping)).toBe(1);
    expect(assets.map((asset) => asset.serial?.value)).toEqual(["AA0001"]);
  });

  it("flags every column of a second table placed beside the first", () => {
    const table = extractRows([
      SIDE_BY_SIDE_HEADER,
      ["Latitude 5440", "LT0001", "16GB", "", "", "PowerEdge R650", "SV0001", "128GB"],
      ["Latitude 5440", "LT0002", "16GB", "", "", "PowerEdge R650", "SV0002", "128GB"],
      ["Latitude 7440", "LT0003", "32GB", "", "", "PowerEdge R750", "SV0003", "256GB"],
    ]);
    expect(table.assets.map((asset) => asset.serial?.value)).toEqual(["LT0001", "LT0002", "LT0003"]);
    const [, , , , , model, serial, ram] = table.mapping;
    expect(model).toMatchObject({
      role: "ignore",
      reason: `"Model" already comes from column A ("Model"); values here were not read`,
      unread: { kind: "role-taken", role: "model" },
    });
    expect(serial).toMatchObject({
      role: "ignore",
      reason: `"Serial number" already comes from column B ("Serial"); values here were not read`,
      unread: { kind: "role-taken", role: "serial" },
    });
    expect(ram).toMatchObject({
      role: "ignore",
      reason: `"RAM" already comes from column C ("RAM"); values here were not read`,
      unread: { kind: "role-taken", role: "ram" },
    });
    expect(countUnread(table.mapping)).toBe(3);
  });

  it("skips the extra rows of a longer table beside a shorter one, never making empty assets", () => {
    const table = extractRows([
      SIDE_BY_SIDE_HEADER,
      ["Latitude 5440", "LT0001", "16GB", "", "", "PowerEdge R650", "SV0001", "128GB"],
      ["Latitude 5440", "LT0002", "16GB", "", "", "PowerEdge R650", "SV0002", "128GB"],
      ["", "", "", "", "", "PowerEdge R750", "SV0003", "256GB"],
      ["", "", "", "", "", "PowerEdge R750", "SV0004", "256GB"],
    ]);
    expect(table.assets.map((asset) => asset.serial?.value)).toEqual(["LT0001", "LT0002"]);
    expect(table.skippedRows).toEqual([
      { rowNumber: 4, reason: "no mapped values" },
      { rowNumber: 5, reason: "no mapped values" },
    ]);
    expect(countUnread(table.mapping)).toBe(3);
  });

  it("does not flag a losing column that holds only placeholders", () => {
    const { mapping } = extractRows([
      ["Serial", "Serial"],
      ["AA0001", "N/A"],
      ["AA0002", "-"],
      ["AA0003", ""],
    ]);
    expect(mapping[1].role).toBe("ignore");
    expect(mapping[1].unread).toBeUndefined();
  });

  it("maps every column of a field that takes several columns", () => {
    const { mapping } = extractRows([
      ["Serial", "Notes", "Notes"],
      ["AA0001", "boxed", "spare charger"],
    ]);
    expect(mapping.map((entry) => entry.role)).toEqual(["serial", "notes", "notes"]);
    expect(countUnread(mapping)).toBe(0);
  });

  it("does not flag columns whose header names no field", () => {
    const { mapping } = extractRows([
      ["Serial", "Budget code", "Phone number"],
      ["AA0001", "CC-410", "+00 000 0000"],
    ]);
    for (const entry of mapping.slice(1)) {
      expect(entry).toMatchObject({ role: "ignore", reason: "no field matched" });
      expect(entry.unread).toBeUndefined();
    }
  });

  it("flags nothing in the bundled samples", () => {
    const files = ["sample_assets_1.xlsx", "sample_assets_2.csv", "unseen_layout.csv"];
    for (const name of files) {
      const { tables } = extractWorkbook(name, readWorkbook(fixtureBuffer(name), name));
      expect(tables.length).toBeGreaterThan(0);
      for (const table of tables) expect([table.sheetName, countUnread(table.mapping)]).toEqual([table.sheetName, 0]);
    }
  });

  it("reads a second table stacked below the first under its own header", () => {
    const { tables } = extractWorkbook("stacked.csv", [
      sheetOf([
        ["Model", "Serial", "RAM"],
        ["Latitude 5440", "LT0001", "16GB"],
        ["Latitude 5440", "LT0002", "16GB"],
        ["", "", ""],
        ["Hostname", "Serial", "RAM"],
        ["srv-db-01", "SV0001", "128GB"],
        ["srv-db-02", "SV0002", "128GB"],
      ]),
    ]);
    const assets = tables.flatMap((table) => table.assets);
    expect(assets.map((asset) => asset.serial?.value)).toEqual(["LT0001", "LT0002", "SV0001", "SV0002"]);
    const servers = assets.filter((asset) => asset.serial?.value.startsWith("SV"));
    expect(servers.map((asset) => asset.extras.hostname)).toEqual(["srv-db-01", "srv-db-02"]);
  });
});

describe("correcting a flagged column by hand", () => {
  const { mapping } = extractRows(DUPLICATE_SERIAL);

  it("treats a column displaced by the user's choice as deliberate", () => {
    const updated = overrideMapping(mapping, 1, "serial");
    expect(updated[1]).toMatchObject({ role: "serial", reason: "set by you" });
    expect(updated[0]).toMatchObject({ role: "ignore", reason: `"serial" moved to another column` });
    expect(updated[0].unread).toBeUndefined();
    expect(countUnread(updated)).toBe(0);
  });

  it("clears the flag when the user ignores the column", () => {
    const updated = overrideMapping(mapping, 1, "ignore");
    expect(updated[1].unread).toBeUndefined();
    expect(countUnread(updated)).toBe(0);
  });

  it("keeps the flag and says the field is free when the winning column moves away", () => {
    const updated = overrideMapping(mapping, 0, "assetTag");
    expect(updated[1]).toMatchObject({
      role: "ignore",
      reason: `"Serial number" is no longer used by another column; map this column to read it`,
      unread: { kind: "role-taken", role: "serial" },
    });
    expect(countUnread(updated)).toBe(1);
  });
});

describe("countUnread", () => {
  it("counts columns of bare numbers with the columns that lost a field", () => {
    const headerless = extractRows([
      ["Dell", "7HKQ2M3", "16"],
      ["Lenovo", "PF3XA9B1", "8"],
      ["HP", "5CG1234XYZ", "32"],
    ]);
    const decimals = extractRows([
      ["Serial", "Wert"],
      ["ABC123X", "14"],
      ["DEF456Y", "15.6"],
      ["GHI789Z", "13,3"],
    ]);
    const yearAndQty = extractRows([
      ["Serial", "Year", "Qty", "Price"],
      ["ABC123X", "2021", "1", "1299"],
      ["DEF456Y", "2022", "2", "1299"],
    ]);
    expect(countUnread(headerless.mapping)).toBe(1);
    expect(countUnread(decimals.mapping)).toBe(1);
    expect(countUnread(yearAndQty.mapping)).toBe(2);
  });
});
