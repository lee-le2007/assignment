import type { Asset, AssetWarning } from "./types";

/** A value below this is highlighted for review. */
export const LOW_CONFIDENCE = 0.6;

const REVIEWED_FIELDS = [
  ["assetType", "type"],
  ["manufacturer", "manufacturer"],
  ["model", "model"],
  ["serial", "serial"],
  ["cpu", "CPU"],
  ["ramGb", "RAM"],
  ["storage", "storage"],
  ["screenInches", "screen"],
] as const;

function normaliseSerial(serial: string): string {
  return serial.replace(/[\s-]/g, "").toUpperCase();
}

/**
 * Data-quality warnings across every asset of every uploaded file (duplicates are often
 * the same machine listed in two sheets or two exports). Returns new objects.
 */
export function annotateQuality(assets: Asset[]): Asset[] {
  const bySerial = new Map<string, Asset[]>();
  for (const asset of assets) {
    if (!asset.serial) continue;
    const key = normaliseSerial(asset.serial.value);
    bySerial.set(key, [...(bySerial.get(key) ?? []), asset]);
  }

  return assets.map((asset) => {
    const warnings: AssetWarning[] = [];
    if (asset.isComputer === false) {
      warnings.push({
        code: "not-a-computer",
        message: `Looks like a ${asset.assetType?.value ?? "non-computer"}, not a computer.`,
      });
    } else if (asset.isComputer === null) {
      warnings.push({
        code: "type-unknown",
        message: asset.assetType
          ? `"${asset.assetType.raw}" (${asset.assetType.value}) — confirm whether it is a computer.`
          : "Asset type could not be determined.",
      });
    }
    if (!asset.serial) {
      warnings.push({ code: "missing-serial", message: "No serial number." });
    } else {
      const twins = bySerial.get(normaliseSerial(asset.serial.value)) ?? [];
      if (twins.length > 1) {
        const others = twins
          .filter((twin) => twin.id !== asset.id)
          .map((twin) => `${twin.sheetName} row ${twin.rowNumber}${twin.fileName !== asset.fileName ? ` (${twin.fileName})` : ""}`);
        warnings.push({ code: "duplicate-serial", message: `Serial also appears in ${others.join(", ")}.` });
      }
    }
    const shaky = REVIEWED_FIELDS.filter(([key]) => {
      const field = asset[key];
      return field !== null && field.confidence < LOW_CONFIDENCE;
    }).map(([, label]) => label);
    if (shaky.length > 0) {
      warnings.push({ code: "low-confidence", message: `Double-check: ${shaky.join(", ")}.` });
    }
    return { ...asset, warnings };
  });
}
