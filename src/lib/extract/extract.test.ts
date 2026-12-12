import { describe, expect, it } from "vitest";
import { extractTable } from "./extract";
import { toCsv, toJson } from "./export";
import { locateTables } from "./locate-table";
import { mapColumns, overrideMapping } from "./map-columns";
import { processFile } from "./process-file";
import { LOW_CONFIDENCE } from "./quality";
import { readWorkbook, WorkbookReadError } from "./read-workbook";
import { bySerial, extractFixture, fixtureBuffer } from "./test-helpers";

describe("sample_assets_1.xlsx", () => {
  const { tables, assets, issues } = extractFixture("sample_assets_1.xlsx");

  it("extracts 15 assets from the main sheet and 4 from 'Sheet1 (2)', skipping the TOTAL row", () => {
    expect(issues).toEqual([]);
    expect(tables.map((table) => [table.sheetName, table.assets.length])).toEqual([
      ["Assets", 15],
      ["Sheet1 (2)", 4],
    ]);
    expect(tables[0].skippedRows).toEqual([{ rowNumber: 21, reason: 'summary row ("TOTAL")' }]);
  });

  it("normalises types, units and placeholders", () => {
    expect(bySerial(assets, "PF3XA9B1").assetType?.value).toBe("laptop");
    expect(bySerial(assets, "C02FK8ZTMD6R").assetType?.value).toBe("laptop"); // "Notebook"
    expect(bySerial(assets, "G6TV1100ZZ").assetType?.value).toBe("desktop"); // "Mini PC"
    expect(bySerial(assets, "CZJ93805KL").assetType?.value).toBe("server"); // "Rack Server"
    expect(bySerial(assets, "S1GH77QX").assetType?.value).toBe("workstation");
    expect(bySerial(assets, "9JZL5N2").ramGb?.value).toBe(32); // "32768 MB"
    expect(bySerial(assets, "9JZL5N2").screenInches).toBeNull(); // "N/A"
    expect(bySerial(assets, "GTR4X93").storage?.value.totalGb).toBe(7680);
  });

  it("reports the spreadsheet row number", () => {
    expect(bySerial(assets, "7HKQ2M3").rowNumber).toBe(5);
  });

  it("parses the combined 'CPU / RAM / Disk' column and the type hidden in 'Equipment'", () => {
    const latitude = bySerial(assets, "8RTQ3L2");
    expect(latitude.assetType?.value).toBe("laptop");
    expect(latitude.manufacturer?.value).toBe("Dell");
    expect(latitude.model?.value).toBe("Latitude 7400");
    expect(latitude.cpu?.value).toBe("i5-8365U");
    expect(latitude.ramGb?.value).toBe(8);
    expect(latitude.storage?.value.totalGb).toBe(256);
    expect(latitude.screenInches?.value).toBe(14);
    expect(bySerial(assets, "2ZK4WD2").assetType?.value).toBe("server");
  });
});

describe("sample_assets_2.csv", () => {
  const { assets } = extractFixture("sample_assets_2.csv");

  it("extracts all 16 rows from the free-text description column", () => {
    expect(assets).toHaveLength(16);
    const elitebook = bySerial(assets, "5CG0451QRS");
    expect([
      elitebook.manufacturer?.value,
      elitebook.model?.value,
      elitebook.cpu?.value,
      elitebook.ramGb?.value,
      elitebook.storage?.value.text,
      elitebook.screenInches?.value,
    ]).toEqual(["HP", "EliteBook 850 G7", "i7-10610U", 16, "512 GB SSD", 15.6]);
    expect(elitebook.extras).toMatchObject({ assetTag: "IT-0001", department: "FIN", purchaseDate: "12/03/2021" });
  });

  it("flags non-computers and leaves the NAS for review", () => {
    expect(bySerial(assets, "CN0ABC1234").isComputer).toBe(false);
    const keyboard = assets.find((asset) => asset.model?.value === "MX Keys");
    expect(keyboard?.isComputer).toBe(false);
    expect(keyboard?.warnings.map((warning) => warning.code)).toEqual(["not-a-computer", "missing-serial"]);
    const nas = bySerial(assets, "2150QWE123");
    expect(nas.assetType?.value).toBe("storage");
    expect(nas.isComputer).toBeNull();
    expect(nas.warnings.map((warning) => warning.code)).toContain("type-unknown");
  });

  it("keeps every value traceable to its source text", () => {
    const surface = bySerial(assets, "0F9876543210");
    expect(surface.ramGb).toMatchObject({ value: 8, source: "parsed", raw: "Microsoft Surface Pro 9 i5 8GB 256GB 13in" });
  });
});

describe("unseen_layout.csv", () => {
  const { tables, assets } = extractFixture("unseen_layout.csv");

  it("treats a repeated header as the same table and skips section, header and total rows", () => {
    expect(tables).toHaveLength(1);
    expect(tables[0].skippedRows.map((row) => row.reason)).toEqual([
      'section or note row ("London office")',
      "repeated header row",
      'section or note row ("Paris office")',
      'summary row ("Total: 7 assets")',
    ]);
    expect(assets).toHaveLength(7);
  });

  it("keeps a numeric serial with leading zeros and converts RAM from MB using the header unit", () => {
    const thinkpad = bySerial(assets, "000123456789");
    // Guessing MB from the bare number gives the same 32 GB, but below the review threshold.
    expect(thinkpad.ramGb?.value).toBe(32);
    expect(thinkpad.ramGb?.confidence).toBeGreaterThanOrEqual(LOW_CONFIDENCE);
    expect(thinkpad.manufacturer?.value).toBe("Lenovo");
  });

  it("canonicalises manufacturer spellings", () => {
    expect(bySerial(assets, "MXL3456QWE").manufacturer?.value).toBe("HP"); // "Hewlett-Packard"
  });

  it("warns about a serial listed twice", () => {
    const twins = assets.filter((asset) => asset.serial?.value === "7XK2M31");
    expect(twins).toHaveLength(2);
    for (const twin of twins) expect(twin.warnings.map((warning) => warning.code)).toContain("duplicate-serial");
  });
});

describe("mapping corrections", () => {
  it("re-extracts with the user's mapping", () => {
    const [sheet] = readWorkbook(fixtureBuffer("sample_assets_2.csv"), "sample_assets_2.csv");
    const located = locateTables(sheet);
    if (located.kind !== "tables") throw new Error("table expected");
    const location = located.tables[0];
    const auto = mapColumns(sheet, location);
    // Say the user decides "Notes" should be ignored and "Asset Tag" is the serial.
    const corrected = overrideMapping(
      overrideMapping(auto, auto.findIndex((entry) => entry.header === "Notes"), "ignore"),
      auto.findIndex((entry) => entry.header === "Asset Tag"),
      "serial",
    );
    const { assets } = extractTable(sheet, location, corrected, "sample_assets_2.csv");
    expect(assets[0].serial?.value).toBe("IT-0001");
    expect(assets[1].extras.notes).toBeUndefined();
  });
});

describe("readWorkbook errors", () => {
  function readError(data: ArrayBuffer, fileName: string): WorkbookReadError {
    try {
      readWorkbook(data, fileName);
    } catch (error) {
      if (error instanceof WorkbookReadError) return error;
      throw error;
    }
    throw new Error("expected readWorkbook to throw");
  }

  it("rejects unsupported file types", () => {
    expect(readError(new ArrayBuffer(8), "report.pdf").kind).toBe("unsupported");
  });

  it("reports an empty file as empty, not as unreadable", () => {
    expect(readError(new ArrayBuffer(0), "assets.xlsx").kind).toBe("empty");
  });
});

describe("processFile", () => {
  it("turns a corrupt file into an error result instead of throwing", () => {
    const corrupt = new Uint8Array([80, 75, 3, 4, 1, 2, 3, 4, 5, 6, 7, 8, 9]).buffer;
    const result = processFile("broken.xlsx", corrupt);
    expect(result).toMatchObject({ status: "error" });
    expect(result.status === "error" && result.message).toMatch(/could not be read/);
  });

  it("reports a sheet with only a title as having no table", () => {
    const csv = new TextEncoder().encode("IT asset register\n\nUpdated monthly\n");
    const result = processFile("notes.csv", csv.buffer);
    expect(result).toMatchObject({ status: "ok", tables: [], issues: [{ kind: "no-table" }] });
  });
});

describe("export", () => {
  const { assets } = extractFixture("sample_assets_1.xlsx");

  it("writes one CSV line per asset with normalised values", () => {
    const lines = toCsv(assets).trim().split("\r\n");
    expect(lines).toHaveLength(assets.length + 1);
    expect(lines[0].split(",").slice(0, 6)).toEqual(["file", "sheet", "row", "assetType", "isComputer", "manufacturer"]);
    expect(lines[1]).toContain("Latitude 5420");
  });

  it("writes JSON that round-trips", () => {
    const parsed = JSON.parse(toJson(assets)) as Array<{ ramGb: number | null }>;
    expect(parsed).toHaveLength(assets.length);
    expect(parsed[0].ramGb).toBe(16);
  });

  it("neutralises spreadsheet formulas in exported text", () => {
    const [first] = assets;
    const csv = toCsv([{ ...first, extras: { notes: "=HYPERLINK(\"x\")" } }]);
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
  });
});
