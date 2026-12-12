import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";
import { extractWorkbook } from "./extract";
import { readWorkbook, WorkbookReadError } from "./read-workbook";
import { bySerial, fixtureBuffer } from "./test-helpers";

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

function utf8(text: string, withBom = false): ArrayBuffer {
  const body = Buffer.from(text, "utf8");
  return toArrayBuffer(withBom ? Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), body]) : body);
}

function utf16le(text: string): ArrayBuffer {
  return toArrayBuffer(Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, "utf16le")]));
}

function utf16be(text: string): ArrayBuffer {
  const body = Buffer.from(text, "utf16le").swap16();
  return toArrayBuffer(Buffer.concat([Buffer.from([0xfe, 0xff]), body]));
}

/** Every character must be in 0x00–0xFF: each becomes exactly that byte, as windows-1252 would store it. */
function singleByte(text: string): ArrayBuffer {
  return toArrayBuffer(Buffer.from(text, "latin1"));
}

function rowsOf(data: ArrayBuffer, fileName: string): string[][] {
  return readWorkbook(data, fileName)[0].rows;
}

function readError(data: ArrayBuffer, fileName: string): WorkbookReadError {
  try {
    readWorkbook(data, fileName);
  } catch (error) {
    if (error instanceof WorkbookReadError) return error;
    throw error;
  }
  throw new Error(`${fileName} was read without an error`);
}

function binaryBook(bookType: "biff8" | "ods"): ArrayBuffer {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([["Serial", "RAM"], ["000123", "16 GB"]]), "Export");
  return XLSX.write(workbook, { type: "array", bookType }) as ArrayBuffer;
}

describe("readWorkbook: CSV text encodings", () => {
  it("splits a semicolon-delimited CSV", () => {
    expect(rowsOf(utf8("Serial;Owner\nAB0001;Pat\n"), "semi.csv")).toEqual([
      ["Serial", "Owner"],
      ["AB0001", "Pat"],
    ]);
  });

  it("reads a tab-delimited .tsv", () => {
    expect(rowsOf(utf8("Serial\tOwner\nAB0001\tPat\n"), "fleet.tsv")).toEqual([
      ["Serial", "Owner"],
      ["AB0001", "Pat"],
    ]);
  });

  it("drops the UTF-8 byte order mark from the first header", () => {
    const [header] = rowsOf(utf8("Serial,Owner\nAB0001,Pat\n", true), "bom.csv");
    expect(header).toEqual(["Serial", "Owner"]);
    expect(header[0].includes("﻿")).toBe(false);
  });

  it("reads a UTF-16 CSV", () => {
    expect(rowsOf(utf16le("Serial,Owner\r\nAB0001,Pat\r\n"), "utf16.csv")).toEqual([
      ["Serial", "Owner"],
      ["AB0001", "Pat"],
    ]);
  });

  it("decodes UTF-8 without a byte order mark as UTF-8", () => {
    const rows = rowsOf(utf8("Owner,City,Gerätetyp\nJürgen Müller,Zürich,Laptop\n"), "utf8.csv");
    expect(rows).toEqual([
      ["Owner", "City", "Gerätetyp"],
      ["Jürgen Müller", "Zürich", "Laptop"],
    ]);
    expect(rows.flat().join("")).not.toContain("Ã");
  });

  it("keeps Vietnamese and Spanish letters in UTF-8 without a byte order mark", () => {
    expect(rowsOf(utf8("Owner,Site,Serial\nNguyễn Văn Đức,Hà Nội,VN0001\nPeñalosa Café,Bogotá,CO0002\n"), "intl.csv")).toEqual([
      ["Owner", "Site", "Serial"],
      ["Nguyễn Văn Đức", "Hà Nội", "VN0001"],
      ["Peñalosa Café", "Bogotá", "CO0002"],
    ]);
  });

  it("reads a UTF-16LE tab-delimited .tsv", () => {
    const rows = rowsOf(utf16le("Gerätetyp\tSeriennummer\tBenutzer\r\nLaptop\tDE00017\tJürgen Müller\r\n"), "fleet.tsv");
    expect(rows).toEqual([
      ["Gerätetyp", "Seriennummer", "Benutzer"],
      ["Laptop", "DE00017", "Jürgen Müller"],
    ]);
  });

  it("reads a UTF-16BE CSV", () => {
    expect(rowsOf(utf16be("Serial,City,Owner\nBE0003,Zürich,Nguyễn An\n"), "be.csv")).toEqual([
      ["Serial", "City", "Owner"],
      ["BE0003", "Zürich", "Nguyễn An"],
    ]);
  });

  const legacyCsv = singleByte("Serial;Owner;Note\nWN0004;J\xfcrgen;Caf\xe9 \x80 99\n");

  it("falls back to windows-1252 when the bytes are not valid UTF-8", () => {
    const [header, row] = rowsOf(legacyCsv, "legacy.csv");
    expect(header).toEqual(["Serial", "Owner", "Note"]);
    expect(row.slice(0, 2)).toEqual(["WN0004", "Jürgen"]);
    expect(row[2].startsWith("Café ")).toBe(true);
  });

  // Some Node releases decode windows-1252 as latin1 (0x80 → U+0080); browsers follow the WHATWG table.
  const runtimeHasWindows1252 = new TextDecoder("windows-1252").decode(Uint8Array.from([0x80])) === "€";
  it.skipIf(!runtimeHasWindows1252)("reads windows-1252 0x80 as the euro sign", () => {
    expect(rowsOf(legacyCsv, "legacy.csv")[1][2]).toBe("Café € 99");
  });

  it("keeps the first header clean with a UTF-8 byte order mark and semicolons", () => {
    const rows = rowsOf(utf8("Gerätetyp;Seriennummer\nPortable;FR0005\n", true), "bom-semi.csv");
    expect(rows[0][0]).toBe("Gerätetyp");
    expect(rows[1]).toEqual(["Portable", "FR0005"]);
  });

  it("keeps leading zeros and dates as typed in a UTF-16 CSV", () => {
    expect(rowsOf(utf16le("Serial,Purchased\n000123,01/02/2025\n"), "dates.csv")).toEqual([
      ["Serial", "Purchased"],
      ["000123", "01/02/2025"],
    ]);
  });

  it("does not treat a sep= line as a header or an asset", () => {
    const fileName = "sep.csv";
    const { tables } = extractWorkbook(fileName, readWorkbook(utf8("sep=;\nSerial;Owner\nSP0007;Zoë\n"), fileName));
    const assets = tables.flatMap((table) => table.assets);
    expect(assets).toHaveLength(1);
    expect(assets[0].serial?.value).toBe("SP0007");
    expect(assets[0].extras.assignedTo).toBe("Zoë");
  });
});

describe("readWorkbook: spreadsheets saved under a text extension", () => {
  it("reads ASCII CSV text saved as .xlsx", () => {
    expect(rowsOf(utf8("Serial,Owner\nAB0001,Pat\n"), "export.xlsx")).toEqual([
      ["Serial", "Owner"],
      ["AB0001", "Pat"],
    ]);
  });

  it("reads an .xlsx renamed to .csv the same as the .xlsx", () => {
    const data = fixtureBuffer("sample_assets_1.xlsx");
    const asXlsx = extractWorkbook("sample_assets_1.xlsx", readWorkbook(data, "sample_assets_1.xlsx"));
    const asCsv = extractWorkbook("sample_assets_1.csv", readWorkbook(data, "sample_assets_1.csv"));
    const summary = (result: typeof asXlsx) =>
      result.tables.map((table) => [table.sheetName, table.location.headerRow, table.assets.map((asset) => asset.serial?.value)]);
    expect(summary(asCsv)).toEqual(summary(asXlsx));
    expect(asCsv.tables.flatMap((table) => table.assets)).toHaveLength(19);
  });

  it.each(["biff8", "ods"] as const)("reads a %s workbook renamed to .csv", (bookType) => {
    const fileName = `renamed-${bookType}.csv`;
    const sheets = readWorkbook(binaryBook(bookType), fileName);
    expect(sheets[0].rows).toEqual([
      ["Serial", "RAM"],
      ["000123", "16 GB"],
    ]);
    const { tables } = extractWorkbook(fileName, sheets);
    expect(bySerial(tables.flatMap((table) => table.assets), "000123").ramGb?.value).toBe(16);
  });

  it("reports a broken zip or a locked OLE file named .csv as unreadable", () => {
    const brokenZip = toArrayBuffer(Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from("junk junk junk")]));
    const lockedOle = toArrayBuffer(Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Buffer.alloc(500)]));
    for (const [data, fileName] of [[brokenZip, "broken.csv"], [lockedOle, "locked.csv"]] as const) {
      const error = readError(data, fileName);
      expect(error.kind).toBe("unreadable");
      expect(error.message).toContain("could not be read");
    }
  });

  it("reports a file holding only a byte order mark as having no data", () => {
    for (const bom of [[0xef, 0xbb, 0xbf], [0xff, 0xfe]]) {
      const error = readError(toArrayBuffer(Uint8Array.from(bom)), "bom-only.csv");
      expect(error.kind).toBe("empty");
      expect(error.message).toContain("has no data in any sheet");
    }
  });
});

describe("readWorkbook: large CSV text", () => {
  function fleetCsv(rowCount: number): string {
    const lines = ["Serial,RAM,Storage,Owner"];
    for (let i = 0; i < rowCount; i++) lines.push(`SN${i}X,16GB,512GB SSD,Jürgen Müller`);
    return `${lines.join("\r\n")}\r\n`;
  }

  it.each([
    ["UTF-16LE", utf16le],
    ["windows-1252", singleByte],
  ] as const)("reads and extracts 5,000 %s rows quickly", (_label, encode) => {
    const data = encode(fleetCsv(5000));
    const started = performance.now();
    const { tables } = extractWorkbook("big.csv", readWorkbook(data, "big.csv"));
    expect(performance.now() - started).toBeLessThan(1500);
    const assets = tables.flatMap((table) => table.assets);
    expect(assets).toHaveLength(5000);
    expect(assets[0].extras.assignedTo).toBe("Jürgen Müller");
  });

  it("truncates a UTF-8 CSV at the row limit with the same notice as an .xlsx", () => {
    const text = fleetCsv(20_001);
    const { issues } = extractWorkbook("big.csv", readWorkbook(utf8(text), "big.csv"));
    const aoa = text.trim().split("\r\n").map((line) => line.split(","));
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(aoa), "Sheet1");
    const xlsx = XLSX.write(workbook, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
    const fromXlsx = extractWorkbook("big.xlsx", readWorkbook(xlsx, "big.xlsx"));

    const truncated = issues.filter((issue) => issue.kind === "truncated");
    expect(truncated.map((issue) => issue.message)).toEqual(["Only the first 20,000 rows were read; 2 more were left out."]);
    expect(fromXlsx.issues.filter((issue) => issue.kind === "truncated").map((issue) => issue.message)).toEqual(
      truncated.map((issue) => issue.message),
    );
  });
});

describe("readWorkbook: hidden sheets", () => {
  function hiddenSheetBook(hidden: 1 | 2, bookType: "xlsx" | "ods" = "xlsx"): ArrayBuffer {
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([["Model", "Serial"], ["Latitude 5420", "VS000001"]]), "Visible");
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([["Model", "Serial"], ["Latitude 7400", "OL000002"]]), "Old");
    workbook.Workbook = { Sheets: [{ name: "Visible", Hidden: 0 }, { name: "Old", Hidden: hidden }] };
    return XLSX.write(workbook, { type: "array", bookType }) as ArrayBuffer;
  }

  it.each([
    ["hidden", 1],
    ["very hidden", 2],
  ] as const)("reads a %s sheet and marks only that sheet as hidden", (_label, hidden) => {
    const fileName = "hidden.xlsx";
    const sheets = readWorkbook(hiddenSheetBook(hidden), fileName);
    const [visible, old] = sheets;
    expect(visible.name).toBe("Visible");
    expect(visible).not.toHaveProperty("hidden");
    expect(old.name).toBe("Old");
    expect(old.hidden).toBe(true);

    const assets = extractWorkbook(fileName, sheets).tables.flatMap((table) => table.assets);
    expect(assets.map((asset) => [asset.sheetName, asset.serial?.value])).toEqual([
      ["Visible", "VS000001"],
      ["Old", "OL000002"],
    ]);
  });

  it.each(["sample_assets_1.xlsx", "sample_assets_2.csv", "unseen_layout.csv"])(
    "marks no sheet of %s as hidden",
    (name) => {
      const sheets = readWorkbook(fixtureBuffer(name), name);
      expect(sheets.length).toBeGreaterThan(0);
      for (const sheet of sheets) expect(sheet).not.toHaveProperty("hidden");
    },
  );

  it("reads a hidden .ods sheet but cannot mark it (known gap: SheetJS reports no hidden flag for .ods)", () => {
    const fileName = "hidden.ods";
    const sheets = readWorkbook(hiddenSheetBook(1, "ods"), fileName);
    expect(sheets.map((sheet) => sheet.name)).toEqual(["Visible", "Old"]);
    for (const sheet of sheets) expect(sheet).not.toHaveProperty("hidden");
    expect(extractWorkbook(fileName, sheets).tables.flatMap((table) => table.assets)).toHaveLength(2);
  });
});
