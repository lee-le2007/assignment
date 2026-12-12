import { readFileSync } from "node:fs";
import { join } from "node:path";
import { extractWorkbook } from "./extract";
import { annotateQuality } from "./quality";
import { readWorkbook } from "./read-workbook";
import type { Asset, RawSheet } from "./types";

export function fixtureBuffer(name: string): ArrayBuffer {
  const bytes = readFileSync(join(process.cwd(), "fixtures", name));
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

export function extractFixture(name: string) {
  const result = extractWorkbook(name, readWorkbook(fixtureBuffer(name), name));
  return { ...result, assets: annotateQuality(result.tables.flatMap((table) => table.assets)) };
}

export function sheetOf(rows: string[][], name = "Sheet1"): RawSheet {
  const width = Math.max(...rows.map((row) => row.length));
  return { name, rowOffset: 0, truncatedRows: 0, rows: rows.map((row) => [...row, ...Array<string>(width - row.length).fill("")]) };
}

export function bySerial(assets: Asset[], serial: string): Asset {
  const asset = assets.find((candidate) => candidate.serial?.value === serial);
  if (!asset) throw new Error(`no asset with serial ${serial}`);
  return asset;
}
