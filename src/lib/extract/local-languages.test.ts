import { describe, expect, it } from "vitest";
import { extractWorkbook } from "./extract";
import { headerScore, MAPPABLE_ROLES } from "./field-dictionary";
import { parseSpecs } from "./parse-specs";
import { sheetOf } from "./test-helpers";
import type { ColumnMapping } from "./types";

function extractRows(rows: string[][]) {
  const { tables } = extractWorkbook("local.csv", [sheetOf(rows)]);
  if (tables.length !== 1) throw new Error(`expected one table, got ${tables.length}`);
  return tables[0];
}

function byHeader(mapping: ColumnMapping[], header: string): ColumnMapping {
  const entry = mapping.find((candidate) => candidate.header === header);
  if (!entry) throw new Error(`no column "${header}"`);
  return entry;
}

function expectMappedByHeader(mapping: ColumnMapping[], expected: Record<string, string>) {
  for (const [header, role] of Object.entries(expected)) {
    const entry = byHeader(mapping, header);
    expect(entry.role, header).toBe(role);
    expect(entry.reason, header).toMatch(/^header ".*" matches /);
  }
}

describe("German and French headers", () => {
  it("maps German headers and reads Zoll", () => {
    const table = extractRows([
      ["Gerätetyp", "Hersteller", "Modell", "Seriennummer", "Prozessor", "Arbeitsspeicher", "Festplatte", "Bildschirm"],
      ["Laptop", "Dell", "Latitude 5420", "7HKQ2M3", "i5-1145G7", "16 GB", "512 GB SSD", "14,0 Zoll"],
      ["Laptop", "Lenovo", "ThinkPad T14", "PF3XA9B1", "i7-1165G7", "8 GB", "256 GB SSD", "14,0 Zoll"],
    ]);
    expectMappedByHeader(table.mapping, {
      Gerätetyp: "assetType",
      Hersteller: "manufacturer",
      Modell: "model",
      Seriennummer: "serial",
      Prozessor: "cpu",
      Arbeitsspeicher: "ram",
      Festplatte: "storage",
      Bildschirm: "screen",
    });
    expect(table.assets[0].screenInches).toMatchObject({ value: 14 });
  });

  it("maps French headers, reads Portable as a laptop and Go as GB", () => {
    const table = extractRows([
      ["Type", "Marque", "Modèle", "Numéro de série", "Processeur", "Mémoire", "Disque", "Écran"],
      ["Portable", "Dell", "Latitude 5420", "7HKQ2M3", "i5-1145G7", "8 Go", "256 Go SSD", "14"],
      ["Portable", "HP", "EliteBook 840 G8", "5CG1234XYZ", "i7-1185G7", "16 Go", "512 Go SSD", "14"],
    ]);
    expectMappedByHeader(table.mapping, {
      Type: "assetType",
      Marque: "manufacturer",
      Modèle: "model",
      "Numéro de série": "serial",
      Processeur: "cpu",
      Mémoire: "ram",
      Disque: "storage",
      Écran: "screen",
    });
    const [first] = table.assets;
    expect(first.assetType?.value).toBe("laptop");
    expect(first.ramGb?.value).toBe(8);
    expect(first.storage?.value).toMatchObject({ totalGb: 256, media: "SSD" });
    expect(first.screenInches?.value).toBe(14);
  });

  it.each([
    "Numéro de série",
    "NUMERO DE SERIE",
    "Numero de serie",
    "No de série",
    "Numéro de série",
  ])("reads %s as an exact serial header", (header) => {
    expect(headerScore(header, "serial")).toBe(1);
  });

  it("reads N° de série as the serial", () => {
    const table = extractRows([
      ["N° de série", "Modèle"],
      ["FR0008", "Latitude 5420"],
    ]);
    expectMappedByHeader(table.mapping, { "N° de série": "serial" });
    expect(table.assets[0].serial?.value).toBe("FR0008");
  });

  it.each(["Bildschirmgröße", "Bildschirmgrösse", "Taille écran", "Diagonale", "ÉCRAN"])(
    "reads %s as the screen size",
    (header) => {
      const table = extractRows([
        ["Serial", header],
        ["ABC123X", "14"],
        ["DEF456Y", "14"],
      ]);
      expect(byHeader(table.mapping, header).role).toBe("screen");
      expect(table.assets[0].screenInches?.value).toBe(14);
    },
  );

  it("does not read the bare German word Speicher as a header, but reads Speicherplatz as storage", () => {
    expect(MAPPABLE_ROLES.map((role) => headerScore("Speicher", role)).every((score) => score === 0)).toBe(true);
    const table = extractRows([
      ["Serial", "Speicherplatz"],
      ["ABC123X", "512 GB"],
      ["DEF456Y", "512 GB"],
    ]);
    expect(byHeader(table.mapping, "Speicherplatz").role).toBe("storage");
    expect(table.assets[0].storage?.value.totalGb).toBe(512);
  });

  it("does not stretch the new words to look-alike headers", () => {
    for (const header of ["Stock", "Zip", "Typo"]) {
      expect(MAPPABLE_ROLES.filter((role) => headerScore(header, role) > 0), header).toEqual([]);
    }
    const table = extractRows([
      ["Serial", "Model", "Stock", "Zip", "Typo"],
      ["ABC123X", "Latitude 5420", "3", "75001", "x"],
      ["DEF456Y", "Latitude 5420", "5", "75002", "x"],
    ]);
    expect(byHeader(table.mapping, "Stock").role).not.toBe("storage");
    expect(byHeader(table.mapping, "Zip").role).not.toBe("assetType");
  });

  it("reads the German Marke (brand) as the manufacturer", () => {
    expect(headerScore("Marke", "manufacturer")).toBeGreaterThan(0);
    const table = extractRows([
      ["Serial", "Marke"],
      ["ABC123X", "Dell"],
    ]);
    expect(byHeader(table.mapping, "Marke").role).toBe("manufacturer");
    expect(table.assets[0].manufacturer?.value).toBe("Dell");
  });

  it("keeps the header as typed; folding is only for matching", () => {
    const table = extractRows([
      ["Numéro de série", "Modèle"],
      ["7HKQ2M3", "Latitude 5420"],
    ]);
    expect(table.mapping[0].header).toBe("Numéro de série");
  });

  it("reads a 5,000-row German/French sheet quickly", () => {
    const rows = [["Gerätetyp", "Hersteller", "Modell", "Numéro de série", "Processeur", "Mémoire", "Disque", "Bildschirm"]];
    for (let i = 0; i < 5000; i++) {
      rows.push(["Portable", "Dell", `Latitude ${5400 + (i % 50)}`, `SN${i}X`, "i5-1145G7", "8 Go", "256 Go SSD", "14,0 Zoll"]);
    }
    const started = performance.now();
    const table = extractRows(rows);
    expect(performance.now() - started).toBeLessThan(1500);
    expect(table.assets).toHaveLength(5000);
    expect(table.assets[4999]).toMatchObject({ ramGb: { value: 8 }, screenInches: { value: 14 } });
  });
});

describe("French and German type cells", () => {
  function typesOf(cells: string[]) {
    const table = extractRows([["Type", "Serial"], ...cells.map((cell, i) => [cell, `SN${1000 + i}X`])]);
    return table.assets.map((asset) => asset.assetType?.value);
  }

  it("reads whole-cell type names", () => {
    expect(
      typesOf(["Portable", "Ordinateur portable", "PC portable", "Ordinateur fixe", "PC fixe", "Serveur", "Tablette",
        "Écran", "ECRAN", "Bildschirm", "Imprimante", "Drucker", "Téléphone", "Handy", "Portable "]),
    ).toEqual(["laptop", "laptop", "laptop", "desktop", "desktop", "server", "tablet", "monitor", "monitor", "monitor",
      "peripheral", "peripheral", "phone", "phone", "laptop"]);
  });

  it("does not read portable inside a longer cell as a laptop", () => {
    const types = typesOf(["portable SSD", "Disque dur portable", "Imprimante portable", "Portable Monitor"]);
    expect(types).not.toContain("laptop");
    expect(types[3]).toBe("monitor");
  });

  it("leaves free-text descriptions as they are parsed today", () => {
    const specs = parseSpecs("HP portable 840 G8 / 16 Go / 512 Go SSD");
    expect(specs.manufacturer?.value).toBe("HP");
    expect(specs.model?.value).toBe("portable 840 G8");
    expect(specs.type).toBeNull();
    expect(specs.ramGb).toBeNull();
    expect(specs.storage).toBeNull();
  });
});
