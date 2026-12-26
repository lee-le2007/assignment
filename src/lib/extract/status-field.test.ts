import { describe, expect, it } from "vitest";
import { extraFieldsInUse, toCsv, toJson } from "./export";
import { extractWorkbook } from "./extract";
import { annotateQuality } from "./quality";
import { sheetOf } from "./test-helpers";
import { CORE_FIELDS, type TableResult } from "./types";

function extractRows(rows: string[][]): TableResult {
  const { tables } = extractWorkbook("status.csv", [sheetOf(rows)]);
  if (tables.length !== 1) throw new Error(`expected one table, got ${tables.length}`);
  return tables[0];
}

const WITH_STATUS = [
  ["Model", "Serial", "Status"],
  ["Latitude 5420", "ABC12345", "Disposed"],
  ["Latitude 7400", "DEF67890", "Stolen"],
];
const WITHOUT_STATUS = WITH_STATUS.map((row) => row.slice(0, 2));

describe("status column", () => {
  it("keeps Status as a field without changing type or computer count", () => {
    const table = extractRows(WITH_STATUS);
    expect(table.mapping[2]).toMatchObject({ header: "Status", role: "status" });
    const assets = annotateQuality(table.assets);
    expect(assets.map((asset) => asset.extras.status)).toEqual(["Disposed", "Stolen"]);

    const classify = (list: typeof assets) => list.map((asset) => [asset.assetType?.value, asset.isComputer]);
    expect(classify(assets)).toEqual([
      ["laptop", true],
      ["laptop", true],
    ]);
    expect(classify(assets)).toEqual(classify(annotateQuality(extractRows(WITHOUT_STATUS).assets)));
  });

  it.each(["Status", "Asset status", "Lifecycle", "Statut", "État", "Zustand"])("maps the header %s to status", (header) => {
    const table = extractRows([
      ["Serial", header],
      ["AB000001", "In use"],
    ]);
    expect(table.mapping[1]).toMatchObject({ header, role: "status" });
    expect(table.assets[0].extras.status).toBe("In use");
  });

  it("does not read a State column (a region in address exports) as status or a core field", () => {
    const table = extractRows([
      ["Serial", "State"],
      ["AB000001", "CA"],
      ["AB000002", "NY"],
    ]);
    const role = table.mapping[1].role;
    expect(role).not.toBe("status");
    expect((CORE_FIELDS as readonly string[]).includes(role)).toBe(false);
    expect(table.assets.every((asset) => asset.extras.status === undefined)).toBe(true);
  });

  it("never guesses status from the values of a headerless column", () => {
    const table = extractRows([
      ["AB000001", "In use"],
      ["AB000002", "Disposed"],
      ["AB000003", "In repair"],
    ]);
    expect(table.location.headerRow).toBeNull();
    expect(table.mapping[0].role).toBe("serial");
    expect(table.mapping[1]).toMatchObject({ role: "ignore", reason: "no field matched" });
  });
});

describe("extra columns shown in the table", () => {
  it("lists only the extra fields that hold a value, in export order", () => {
    const { assets } = extractRows([
      ["Model", "Serial", "Status", "Department", "Location"],
      ["Latitude 5420", "ABC12345", "Disposed", "", ""],
      ["Latitude 7400", "DEF67890", "", "Finance", ""],
    ]);
    expect(extraFieldsInUse(assets)).toEqual(["department", "status"]);
  });

  it("lists none when the file has only core fields", () => {
    expect(extraFieldsInUse(extractRows(WITHOUT_STATUS).assets)).toEqual([]);
  });
});

describe("status in the export", () => {
  it("writes status right after notes in CSV and in every JSON object", () => {
    const { assets } = extractRows(WITH_STATUS);
    const [header, ...lines] = toCsv(assets).trim().split("\r\n");
    const columns = header.split(",");
    const statusAt = columns.indexOf("status");
    expect(statusAt).toBe(columns.indexOf("notes") + 1);
    expect(lines.map((line) => line.split(",")[statusAt])).toEqual(["Disposed", "Stolen"]);

    const parsed = JSON.parse(toJson(assets)) as Array<{ status: string | null }>;
    expect(parsed.map((asset) => asset.status)).toEqual(["Disposed", "Stolen"]);
  });

  it("neutralises a formula in a status cell", () => {
    const { assets } = extractRows([
      ["Model", "Serial", "Status"],
      ["Latitude 5420", "ABC12345", '=HYPERLINK("x")'],
    ]);
    expect(assets[0].extras.status).toBe('=HYPERLINK("x")');
    expect(toCsv(assets)).toContain(`"'=HYPERLINK(""x"")"`);
  });
});
