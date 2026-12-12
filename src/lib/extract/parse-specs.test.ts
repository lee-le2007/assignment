import { describe, expect, it } from "vitest";
import { parseSpecs } from "./parse-specs";

function summary(text: string) {
  const specs = parseSpecs(text);
  return {
    manufacturer: specs.manufacturer?.value ?? null,
    model: specs.model?.value ?? null,
    cpu: specs.cpu?.value ?? null,
    ramGb: specs.ramGb?.value ?? null,
    storage: specs.storage?.value.text ?? null,
    screen: specs.screenInches?.value ?? null,
    type: specs.type?.value ?? null,
  };
}

describe("parseSpecs", () => {
  it("splits a slash-separated description (brief example)", () => {
    expect(summary("HP EliteBook 840 G8 / i5 / 16GB / 256GB SSD / 14in")).toEqual({
      manufacturer: "HP",
      model: "EliteBook 840 G8",
      cpu: "i5",
      ramGb: 16,
      storage: "256 GB SSD",
      screen: 14,
      type: "laptop",
    });
  });

  it("handles comma lists with labelled RAM", () => {
    expect(summary("Lenovo ThinkPad X1 Carbon Gen 9, Core i7-1165G7, 16 GB RAM, 1TB SSD, 14 inch")).toMatchObject({
      model: "ThinkPad X1 Carbon Gen 9",
      cpu: "Core i7-1165G7",
      ramGb: 16,
      storage: "1 TB SSD",
      screen: 14,
    });
  });

  it("takes the first unlabelled size as RAM even when it is large (servers)", () => {
    expect(summary("Dell PowerEdge R650 (2x Xeon Gold 5318Y, 512GB, 6x 3.84TB SSD)")).toMatchObject({
      manufacturer: "Dell",
      model: "PowerEdge R650",
      cpu: "2× Xeon Gold 5318Y",
      ramGb: 512,
      storage: "6 × 3.84 TB SSD",
      type: "server",
    });
  });

  it("does not mistake a model number ending in G for a size", () => {
    expect(summary("Acer Veriton X2680G i3-10105 8 GB 1 TB HDD")).toMatchObject({
      model: "Veriton X2680G",
      ramGb: 8,
      storage: "1 TB HDD",
    });
  });

  it("keeps RAM when the next token is a labelled disk", () => {
    expect(summary("Dell Latitude 3420 i5-1135G7 8GB 256GB SSD 14in")).toMatchObject({ ramGb: 8, storage: "256 GB SSD" });
  });

  it("separates the CPU vendor from the model", () => {
    expect(summary('Lenovo ThinkPad E14 Gen 4 AMD Ryzen 5 5625U 16GB 512GB 14"')).toMatchObject({
      model: "ThinkPad E14 Gen 4",
      cpu: "AMD Ryzen 5 5625U",
    });
  });

  it("tells HPE from HP and reads pipe separators", () => {
    expect(summary("HPE ProLiant DL360 Gen10 Plus - 2 x Xeon Silver 4310 - 128 GB - 2 x 960GB SSD")).toMatchObject({
      manufacturer: "HPE",
      model: "ProLiant DL360 Gen10 Plus",
      ramGb: 128,
      storage: "2 × 960 GB SSD",
    });
    expect(summary("Dell Precision 3660 Tower | i9-12900K | 64GB | 2TB NVMe")).toMatchObject({
      model: "Precision 3660 Tower",
      type: "workstation",
    });
  });

  it("spots non-computers and drops the type word from the model", () => {
    expect(summary("Dell P2422H 24in Monitor")).toMatchObject({ model: "P2422H", screen: 24, type: "monitor" });
    expect(summary("Logitech MX Keys keyboard")).toMatchObject({ model: "MX Keys", type: "peripheral" });
    expect(summary("Dell Latitude 7400 laptop")).toMatchObject({ model: "Latitude 7400", type: "laptop" });
  });

  it("infers the manufacturer from a product family when no brand is written", () => {
    expect(summary("OptiPlex 7090 i7 16GB")).toMatchObject({ manufacturer: "Dell", model: "OptiPlex 7090", type: "desktop" });
  });

  it("returns nulls for text with no specs", () => {
    expect(summary("returned - spare")).toMatchObject({ manufacturer: null, cpu: null, ramGb: null, storage: null });
  });
});
