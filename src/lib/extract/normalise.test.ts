import { describe, expect, it } from "vitest";
import { isNullish, parseRam, parseScreen, parseStorage, unitHintFromHeader } from "./normalise";

describe("parseRam", () => {
  it.each([
    ["16GB", 16],
    ["16 GB", 16],
    ["8gb", 8],
    ["16 gig", 16],
    ["32768 MB", 32],
    ["0.5 TB", 512],
  ])("reads %s as %d GB", (raw, gb) => {
    expect(parseRam(raw)?.value).toBe(gb);
  });

  it("uses the unit from the header for bare numbers", () => {
    expect(parseRam("16384", "mb")).toEqual({ value: 16, confidence: 0.9 });
  });

  it("guesses MB for large bare numbers and GB for small ones, with lower confidence", () => {
    expect(parseRam("16384")).toEqual({ value: 16, confidence: 0.7 });
    expect(parseRam("16")).toEqual({ value: 16, confidence: 0.7 });
  });

  it("rejects placeholders and out-of-range values", () => {
    expect(parseRam("N/A")).toBeNull();
    expect(parseRam("-")).toBeNull();
    expect(parseRam("99999 GB")).toBeNull();
  });
});

describe("parseStorage", () => {
  it("sums multiplied drives and keeps the media", () => {
    expect(parseStorage("4 x 1.92TB SSD (RAID 5)")?.value).toEqual({
      totalGb: 7680,
      media: "SSD",
      text: "4 × 1.92 TB SSD",
    });
    expect(parseStorage("2x 1TB SSD")?.value.totalGb).toBe(2000);
  });

  it.each([
    ["512GB SSD", 512, "SSD"],
    ["256 GB NVMe", 256, "NVMe"],
    ["1 TB HDD", 1000, "HDD"],
    ["8x 2.4TB SAS", 19200, "SAS"],
    ["1TB", 1000, null],
  ])("reads %s", (raw, totalGb, media) => {
    const storage = parseStorage(raw)?.value;
    expect(storage?.totalGb).toBe(totalGb);
    expect(storage?.media).toBe(media);
  });

  it("treats a bare number as GB with low confidence", () => {
    expect(parseStorage("256")).toMatchObject({ value: { totalGb: 256 }, confidence: 0.6 });
  });
});

describe("parseScreen", () => {
  it.each([
    ['14"', 14],
    ["14 inch", 14],
    ["14.2in", 14.2],
    ["24-inch", 24],
    ["15.6 inch", 15.6],
  ])("reads %s", (raw, inches) => {
    expect(parseScreen(raw)).toEqual({ value: inches, confidence: 1 });
  });

  it("accepts a bare size with lower confidence and rejects placeholders", () => {
    expect(parseScreen("14")).toEqual({ value: 14, confidence: 0.8 });
    expect(parseScreen("N/A")).toBeNull();
    expect(parseScreen("-")).toBeNull();
    expect(parseScreen("3")).toBeNull();
  });
});

describe("French and German units", () => {
  it.each([
    ["14,0 Zoll", 14],
    ["15,6 Zoll", 15.6],
    ["14 ZOLL", 14],
    ["13 pouces", 13],
    ["27 pouce", 27],
  ])("reads the screen size %s", (raw, inches) => {
    expect(parseScreen(raw)).toEqual({ value: inches, confidence: 1 });
  });

  it.each([
    ["8 Go", 8],
    ["16Go", 16],
    ["512 Mo", 0.5],
  ])("reads the RAM %s", (raw, gb) => {
    expect(parseRam(raw)).toEqual({ value: gb, confidence: 1 });
  });

  it("reads Go before a memory word", () => {
    expect(parseRam("8 Go DDR4")).toEqual({ value: 8, confidence: 1 });
  });

  it.each([
    ["512 Go", 512, null],
    ["1 To", 1000, null],
    ["1,5 To", 1500, null],
    ["512 Go SSD", 512, "SSD"],
    ["1 To HDD", 1000, "HDD"],
    ["256 Go NVMe", 256, "NVMe"],
  ])("reads the storage %s", (raw, totalGb, media) => {
    expect(parseStorage(raw)).toMatchObject({ value: { totalGb, media }, confidence: 1 });
  });

  it("does not read Mo as a storage unit", () => {
    expect(parseStorage("500 Mo")).toBeNull();
  });

  it("does not read a range or a duration as RAM or storage", () => {
    expect(parseRam("1 to 3 years")).toBeNull();
    expect(parseStorage("1 to 3 years")).toBeNull();
    expect(parseRam("36 months")).toBeNull();
    expect(parseRam("36 mois")).toBeNull();
    expect(parseRam("36 mo")).toBeNull();
  });
});

describe("helpers", () => {
  it("recognises placeholder values", () => {
    expect(["", "-", "N/A", "n/a", "TBC", "unknown"].every(isNullish)).toBe(true);
    expect(isNullish("Dell")).toBe(false);
  });

  it("reads units written in headers", () => {
    expect(unitHintFromHeader("Mem (MB)")).toBe("mb");
    expect(unitHintFromHeader("RAM GB")).toBe("gb");
    expect(unitHintFromHeader("Screen (inches)")).toBe("in");
    expect(unitHintFromHeader("Memory")).toBeNull();
  });
});
