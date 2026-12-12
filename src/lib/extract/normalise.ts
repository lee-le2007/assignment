import type { ParsedValue, StorageInfo, StorageMedia } from "./types";

const NULLISH = new Set(["", "-", "--", "—", "n/a", "na", "n.a.", "none", "null", "nil", "unknown", "?", "tbc", "tbd", "x"]);

/** Placeholder values people type for "nothing here". */
export function isNullish(value: string): boolean {
  return NULLISH.has(value.trim().toLowerCase());
}

/** Lowercase with accents removed, for matching only: "Écran" → "ecran", "Größe" → "grosse". */
export function foldAccents(text: string): string {
  return text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/ß/g, "ss");
}

/** Unit written in a header, e.g. "Mem (MB)" → "mb", "Screen (in)" → "in". */
export type UnitHint = "mb" | "gb" | "tb" | "in" | null;

export function unitHintFromHeader(header: string): UnitHint {
  // Size units first: in "Storage (in TB)" the "in" is a word, not inches.
  const size = /(?:\(|\[|\s|^)(mb|mib|gb|gib|tb)(?:\)|\]|\s|$)/i.exec(header)?.[1].toLowerCase();
  if (size === "mb" || size === "mib") return "mb";
  if (size === "gb" || size === "gib") return "gb";
  if (size === "tb") return "tb";
  return /(?:\(|\[|\s|^)(in|inch|inches|")(?:\)|\]|\s|$)/i.test(header) ? "in" : null;
}

const RAM_MIN_GB = 0.5;
const RAM_MAX_GB = 4096;

/** "16,384" → 16384 (grouping comma); "1,5" → 1.5 (decimal comma). */
function toNumber(text: string): number {
  const ungrouped = /^\d{1,3}(,\d{3})+$/.test(text) ? text.replace(/,/g, "") : text;
  return Number.parseFloat(ungrouped.replace(",", "."));
}

/** French "go"/"mo" are also English words, so they count only at the end or before a memory word. */
const AFTER_FRENCH_RAM_UNIT = /^\s*(?:(?:(?:lp)?ddr\w*|ram)\b[\s\S]*)?$/;

/**
 * A RAM cell: "16GB", "16 gig", "32768 MB", "2 x 8GB", "DDR4 16GB", "8 Go", "16" (unit from header or guessed).
 * A bare number ≥ 512 with no unit is read as MB (nobody has 512 GB in a laptop column and
 * "16384" is a common MB export); anything else bare is GB with lower confidence.
 * A number followed by words but no unit ("36 months") is not RAM.
 */
export function parseRam(raw: string, unitHint: UnitHint = null): ParsedValue<number> | null {
  const text = raw.trim().toLowerCase().replace(/^(?:(?:lp)?ddr\d?x?|ram|memory)\s*[:-]?\s*/, "");
  if (isNullish(text)) return null;
  const match =
    /^(?:(\d+)\s*[x×]\s*)?(\d{1,3}(?:,\d{3})+|\d+(?:[.,]\d+)?)\s*(gb|gib|g|gig|gigs|gigabytes?|mb|mib|megabytes?|tb|go|mo)?\b([\s\S]*)$/.exec(
      text,
    );
  if (!match) return null;
  const written = match[3];
  const rest = match[4];
  if ((written === "go" || written === "mo") && !AFTER_FRENCH_RAM_UNIT.test(rest)) return null;
  if (!written && /^\s*\p{L}/u.test(rest)) return null;
  const amount = toNumber(match[2]) * (match[1] ? Number.parseInt(match[1], 10) : 1);
  // Only size units mean anything for RAM; an inch hint from a mislabelled header is ignored.
  const unit = written ?? (unitHint === "in" ? null : unitHint);
  let gb: number;
  let confidence: number;
  if (unit === null) {
    gb = amount >= 512 ? amount / 1024 : amount;
    confidence = 0.7;
  } else if (unit.startsWith("m")) {
    gb = amount / 1024;
    confidence = written ? 1 : 0.9;
  } else if (unit === "tb") {
    gb = amount * 1024;
    confidence = written ? 1 : 0.9;
  } else {
    gb = amount;
    confidence = written ? 1 : 0.9;
  }
  if (gb < RAM_MIN_GB || gb > RAM_MAX_GB) return null;
  return { value: Math.round(gb * 100) / 100, confidence };
}

const SCREEN_MIN_IN = 7;
const SCREEN_MAX_IN = 49;

/** A screen cell: '14"', "14 inch", "14.2in", "24-inch", "14,0 Zoll", "13 pouces", "14". */
export function parseScreen(raw: string, unitHint: UnitHint = null): ParsedValue<number> | null {
  const text = raw.trim().toLowerCase();
  if (isNullish(text)) return null;
  // (?![\dx×]) rejects resolutions such as "1920x1080".
  const match = /^(\d{1,2}(?:[.,]\d{1,2})?)(?![\dx×])\s*(?:-?\s*(inch(?:es)?|in\b|zoll\b|pouces?\b|"|”|''|′′))?/.exec(text);
  if (!match) return null;
  const inches = toNumber(match[1]);
  if (inches < SCREEN_MIN_IN || inches > SCREEN_MAX_IN) return null;
  const hasUnit = Boolean(match[2]) || unitHint === "in";
  return { value: inches, confidence: hasUnit ? 1 : 0.8 };
}

const MEDIA_PATTERNS: Array<{ pattern: RegExp; media: StorageMedia }> = [
  { pattern: /\bnvme\b|\bm\.2\b/i, media: "NVMe" },
  { pattern: /\bssd\b|\bsolid state\b|\bflash\b/i, media: "SSD" },
  { pattern: /\bsas\b/i, media: "SAS" },
  { pattern: /\bemmc\b/i, media: "eMMC" },
  { pattern: /\bhdd\b|\bsata\b|\bhard (disk|drive)\b|\brpm\b/i, media: "HDD" },
];

export function detectMedia(text: string): StorageMedia | null {
  return MEDIA_PATTERNS.find(({ pattern }) => pattern.test(text))?.media ?? null;
}

/**
 * "4 x 1.92TB" / "2x 1TB" / "512GB" / "1 To" → GB (decimal, as disks are sold).
 * French "to"/"go" are also English words, so they count only at the end or before a media word.
 */
const SIZE_TOKEN =
  /(?<![a-z0-9.])(?:(\d+)\s*[x×]\s*)?(\d{1,3}(?:,\d{3})+|\d+(?:[.,]\d+)?)\s*(?:(tb|gb|mb)(?![a-z0-9])|(to|go)(?=\s*$|\s+(?:nvme|m\.2|ssd|flash|sas|emmc|hdd|sata)\b))/gi;

const FRENCH_SIZE_UNITS: Record<string, string> = { to: "tb", go: "gb" };

export function formatCapacity(gb: number): string {
  if (gb >= 1000) {
    const tb = gb / 1000;
    return `${Number.isInteger(tb) ? tb : Number(tb.toFixed(2))} TB`;
  }
  return `${Math.round(gb)} GB`;
}

function describeStorage(parts: Array<{ count: number; sizeGb: number }>, media: StorageMedia | null): string {
  const body = parts
    .map(({ count, sizeGb }) => (count > 1 ? `${count} × ${formatCapacity(sizeGb)}` : formatCapacity(sizeGb)))
    .join(" + ");
  return media ? `${body} ${media}` : body;
}

/** Storage built from size tokens already classified as storage. */
export function buildStorage(
  parts: Array<{ count: number; sizeGb: number }>,
  media: StorageMedia | null,
): StorageInfo | null {
  if (parts.length === 0) return null;
  const totalGb = parts.reduce((sum, part) => sum + part.count * part.sizeGb, 0);
  return { totalGb: Math.round(totalGb * 100) / 100, media, text: describeStorage(parts, media) };
}

export function sizeToGb(amount: number, unit: string): number {
  const lower = unit.toLowerCase();
  if (lower === "tb") return amount * 1000;
  if (lower === "mb") return amount / 1000;
  return amount;
}

/** A storage cell: "512GB SSD", "2x 1TB SSD", "4 x 1.92TB SSD (RAID 5)", "1 TB HDD", "256" (GB). */
export function parseStorage(raw: string, unitHint: UnitHint = null): ParsedValue<StorageInfo> | null {
  const text = raw.trim();
  if (isNullish(text)) return null;
  const media = detectMedia(text);
  const parts: Array<{ count: number; sizeGb: number }> = [];
  for (const match of text.matchAll(SIZE_TOKEN)) {
    const count = match[1] ? Number.parseInt(match[1], 10) : 1;
    const unit = match[3] ?? FRENCH_SIZE_UNITS[match[4].toLowerCase()];
    parts.push({ count, sizeGb: sizeToGb(toNumber(match[2]), unit) });
  }
  if (parts.length > 0) {
    const storage = buildStorage(parts, media);
    return storage && { value: storage, confidence: 1 };
  }
  const bare = /^(\d{1,3}(?:,\d{3})+|\d+(?:[.,]\d+)?)$/.exec(text);
  if (bare) {
    const unit = unitHint === "tb" || unitHint === "mb" ? unitHint : "gb";
    const storage = buildStorage([{ count: 1, sizeGb: sizeToGb(toNumber(bare[1]), unit) }], media);
    return storage && { value: storage, confidence: unitHint ? 0.9 : 0.6 };
  }
  return null;
}

/** Collapse whitespace; keep the user's text otherwise. */
export function cleanText(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}
