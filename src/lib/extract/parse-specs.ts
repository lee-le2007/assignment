import type { AssetType, ParsedValue, StorageInfo } from "./types";
import { buildStorage, detectMedia, parseScreen, sizeToGb } from "./normalise";
import { findBrand, findFamily, findTypeWord, type TextMatch } from "./vocabulary";

/** Everything a free-text cell such as "HP EliteBook 840 G8 / i5 / 16GB / 256GB SSD / 14in" can tell us. */
export interface ParsedSpecs {
  manufacturer: ParsedValue<string> | null;
  model: ParsedValue<string> | null;
  cpu: ParsedValue<string> | null;
  ramGb: ParsedValue<number> | null;
  storage: ParsedValue<StorageInfo> | null;
  screenInches: ParsedValue<number> | null;
  type: ParsedValue<AssetType> | null;
}

const CPU_PATTERNS: RegExp[] = [
  // Intel Core: "Intel Core i7-1185G7", "Core i5 11th gen", "i9-12900HK", "Core Ultra 7 155H", "i5"
  /(?:intel\s+)?(?:core\s+)?ultra\s+[579](?:\s+\d{3}[a-z]{0,2})?/i,
  /(?:intel\s+)?(?:core\s+)?i[3579](?:[-\s]?\d{4,5}[a-z]{0,2}\d?)?(?:\s+\d{1,2}(?:st|nd|rd|th)\s+gen)?(?![a-z0-9])/i,
  // Xeon: "2 x Xeon Silver 4210", "Xeon W-1350", "Xeon E-2224", "Xeon Gold 5318Y"
  /(?:\d+\s*[x×]\s*)?(?:intel\s+)?xeon\s+(?:(?:platinum|gold|silver|bronze)\s+\d{4}[a-z]?|[we]-?\d{4}[a-z]?|e[357]-\d{4}\s*v\d|\w+)/i,
  // AMD: "AMD Ryzen 5 5625U", "Ryzen 7 PRO 5850U", "Ryzen V1500B", "EPYC 7302", "Threadripper PRO 5975WX"
  /(?:amd\s+)?ryzen\s+(?:threadripper\s+)?(?:\d\s+)?(?:pro\s+)?[a-z]?\d{4}[a-z]{0,2}/i,
  /(?:amd\s+)?ryzen\s+[3579](?![a-z0-9])/i,
  /(?:\d+\s*[x×]\s*)?(?:amd\s+)?(?:epyc|threadripper)(?:\s+pro)?\s+\d{4}[a-z]{0,2}/i,
  // Apple silicon: "Apple M2 Pro", "M1 Max"
  /(?:apple\s+)?m[1-5](?:\s+(?:pro|max|ultra))?(?![a-z0-9])/i,
  /(?:intel\s+)?(?:celeron|pentium|atom)(?:\s+(?:gold|silver))?\s*[a-z]?\d{3,5}[a-z]?/i,
  /(?:qualcomm\s+)?snapdragon\s+(?:x\s+(?:elite|plus)|\w+)/i,
];

function findCpu(text: string): (TextMatch & { value: string }) | null {
  let best: (TextMatch & { value: string }) | null = null;
  for (const pattern of CPU_PATTERNS) {
    const match = pattern.exec(text);
    if (match && (!best || match.index < best.index)) {
      best = { index: match.index, length: match[0].length, value: match[0].trim() };
    }
  }
  return best;
}

/** Tidy a CPU string: "intel core i7-1185g7" → "Intel Core i7-1185G7", "2 x Xeon" → "2× Xeon". */
export function formatCpu(raw: string): string {
  return raw
    .replace(/\s+/g, " ")
    .replace(/^(\d+)\s*[x×]\s*/i, "$1× ")
    .replace(/\b(intel|amd|apple|core|xeon|ryzen|epyc|celeron|pentium|atom|ultra|gold|silver|bronze|platinum|pro|max)\b/gi,
      (word) => (word.toLowerCase() === "amd" ? "AMD" : word[0].toUpperCase() + word.slice(1).toLowerCase()))
    .replace(/\b(i[3579])-(\d{4,5})([a-z]{0,2}\d?)\b/gi, (_m, family: string, num: string, suffix: string) =>
      `${family.toLowerCase()}-${num}${suffix.toUpperCase()}`)
    .trim();
}

const RAM_WORDS = /^\s*(?:ram|memory|mem|ddr\d?|lpddr\d?x?)\b/i;
const RAM_WORDS_BEFORE = /\b(?:ram|memory|mem)\s*[:=]?\s*$/i;
const STORAGE_WORDS_AFTER = /^\s*(?:[a-z][\w.]*\s+)?(?:ssd|hdd|nvme|sas|sata|emmc|flash|storage|disk|drive|m\.2)\b/i;
const STORAGE_WORDS_BEFORE = /\b(?:ssd|hdd|nvme|storage|disk|drive)\s*[:=]?\s*$/i;

// No bare "g": "5G" and "4G LTE" are modems, not memory.
const SIZE_TOKEN = /(?<![a-z0-9.])(?:(\d+)\s*[x×]\s*)?(\d+(?:[.,]\d+)?)\s*(tb|gb|gig|mb)(?![a-z0-9])/gi;
/** Graphics card memory ("RTX A4000 16GB") is neither RAM nor storage. */
const GPU_BEFORE = /\b(?:rtx|gtx|quadro|geforce|radeon|gpu|graphics|vram)\b[^,;/|]*$/i;

interface SizeToken extends TextMatch {
  count: number;
  amount: number;
  unit: string;
  kind: "ram" | "storage" | "unknown";
}

function findSizeTokens(text: string): SizeToken[] {
  const tokens: SizeToken[] = [];
  for (const match of text.matchAll(SIZE_TOKEN)) {
    const index = match.index;
    const after = text.slice(index + match[0].length, index + match[0].length + 14);
    const before = text.slice(Math.max(0, index - 10), index);
    if (GPU_BEFORE.test(text.slice(Math.max(0, index - 25), index))) continue;
    const unit = match[3].toLowerCase().startsWith("g") ? "gb" : match[3].toLowerCase();
    let kind: SizeToken["kind"] = "unknown";
    if (RAM_WORDS.test(after) || RAM_WORDS_BEFORE.test(before)) kind = "ram";
    else if (STORAGE_WORDS_AFTER.test(after) || STORAGE_WORDS_BEFORE.test(before) || match[1] || unit === "tb") {
      kind = "storage";
    }
    tokens.push({
      index,
      length: match[0].length,
      count: match[1] ? Number.parseInt(match[1], 10) : 1,
      amount: Number.parseFloat(match[2].replace(",", ".")),
      unit,
      kind,
    });
  }
  return tokens;
}

/**
 * RAM vs storage when the text does not say which:
 * a keyword ("RAM", "SSD"…), a TB unit or an "N x" multiplier decides first; of the remaining
 * unlabelled sizes the first is RAM, the rest are storage — the order people write specs in.
 */
function splitMemoryAndStorage(text: string, tokens: SizeToken[]) {
  let ramGb: ParsedValue<number> | null = null;
  const explicitRam = tokens.find((token) => token.kind === "ram");
  if (explicitRam) {
    const gb = explicitRam.unit === "mb" ? explicitRam.amount / 1024 : explicitRam.amount;
    ramGb = { value: gb, confidence: 0.95 };
  }
  const storageTokens = tokens.filter((token) => token.kind === "storage");
  let allLabelled = true;
  for (const token of tokens.filter((t) => t.kind === "unknown")) {
    if (!ramGb && token.unit !== "tb" && token.amount <= 4096) {
      ramGb = { value: token.unit === "mb" ? token.amount / 1024 : token.amount, confidence: 0.7 };
    } else {
      storageTokens.push(token);
      allLabelled = false;
    }
  }
  const storageInfo = buildStorage(
    storageTokens
      .sort((a, b) => a.index - b.index)
      .map((token) => ({ count: token.count, sizeGb: sizeToGb(token.amount, token.unit) })),
    detectMedia(text),
  );
  const storage = storageInfo && { value: storageInfo, confidence: allLabelled ? 0.9 : 0.7 };
  return { ramGb, storage };
}

const SCREEN_TOKEN = /(\d{1,2}(?:\.\d{1,2})?)\s*(?:-?\s*(?:inch(?:es)?|in(?![a-z]))|"|”|'')/i;

function findScreen(text: string): (TextMatch & { inches: number }) | null {
  const match = SCREEN_TOKEN.exec(text);
  if (!match) return null;
  const parsed = parseScreen(match[0]);
  return parsed ? { index: match.index, length: match[0].length, inches: parsed.value } : null;
}

const MODEL_STOP = /\s[-–|/]\s|,|\(|\||;|\s\/|\/\s/;
const TRAILING_NOISE =
  /\s+(?:laptop|notebook|desktop|server|workstation|monitor|keyboard|mouse|nas|pc|computer|tablet|2-in-1)\s*$/i;

function extractModel(text: string, brand: TextMatch | null, cutPoints: number[]): string | null {
  const start = brand ? brand.index + brand.length : 0;
  let end = text.length;
  for (const cut of cutPoints) if (cut >= start && cut < end) end = cut;
  const stop = MODEL_STOP.exec(text.slice(start, end));
  if (stop) end = start + stop.index;
  let model = text.slice(start, end).replace(/^[\s\-–:|/,]+|[\s\-–:|/,]+$/g, "");
  while (TRAILING_NOISE.test(model)) model = model.replace(TRAILING_NOISE, "");
  model = model.replace(/\s+(?:intel|amd)$/i, "").trim();
  return model.length >= 2 ? model : null;
}

export function parseSpecs(rawText: string): ParsedSpecs {
  const text = rawText.replace(/\s+/g, " ").trim();
  const cpu = findCpu(text);
  // "Intel" in "Intel Core i7" names the CPU's maker, not the computer's: look for the brand outside the CPU.
  const brand = findBrand(cpu ? text.slice(0, cpu.index) + " ".repeat(cpu.length) + text.slice(cpu.index + cpu.length) : text);
  const family = findFamily(text);
  const sizes = findSizeTokens(text);
  const screen = findScreen(text);
  const typeWord = findTypeWord(text);

  const { ramGb, storage } = splitMemoryAndStorage(text, sizes);

  const cutPoints = [cpu?.index, sizes[0]?.index, screen?.index].filter((n): n is number => n !== undefined);
  const model = extractModel(text, brand, cutPoints);

  let manufacturer: ParsedValue<string> | null = null;
  if (brand) manufacturer = { value: brand.canonical, confidence: 0.9 };
  else if (family?.manufacturer) manufacturer = { value: family.manufacturer, confidence: 0.7 };

  let type: ParsedValue<AssetType> | null = null;
  if (typeWord && !(typeWord.type === "desktop" && family)) type = { value: typeWord.type, confidence: 0.85 };
  else if (family) type = { value: family.type, confidence: 0.75 };

  return {
    manufacturer,
    model: model ? { value: model, confidence: brand ? 0.85 : family ? 0.75 : 0.5 } : null,
    cpu: cpu ? { value: formatCpu(cpu.value), confidence: 0.85 } : null,
    ramGb,
    storage,
    screenInches: screen ? { value: screen.inches, confidence: 0.9 } : null,
    type,
  };
}
