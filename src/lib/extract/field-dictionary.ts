import type { ColumnRole } from "./types";
import { foldAccents, isNullish, parseRam, parseScreen, parseStorage } from "./normalise";
import { parseSpecs } from "./parse-specs";
import { canonicalBrand, findFamily, findTypeWord } from "./vocabulary";

export type MappableRole = Exclude<ColumnRole, "ignore">;

interface FieldDefinition {
  label: string;
  /** Normalised header phrases (see normaliseHeader). */
  synonyms: string[];
  /** Headers containing any of these phrases never map to this role. */
  excludes?: string[];
  /** 0..1 — how much a single cell looks like this field. Omitted = header-only field. */
  content?: (value: string) => number;
  /** More than one column may take this role. */
  multiple?: boolean;
}

const DATE_LIKE = /^(\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}|\d{1,2}[\s-][a-z]{3,9}[\s-]\d{2,4}|[a-z]{3,9}\s\d{1,2},?\s\d{4})$/i;
const SERIAL_LIKE = /^[a-z0-9][a-z0-9\-/.]{4,24}$/i;
/** "8 to 16 GB", "1 to 3 years": a range, not one size (and not the French unit "To"). */
const NUMBER_RANGE = /\d\s+to\s+\d/i;
const CPU_HINT = /\b(i[3579]\b|i[3579]-|core|xeon|ryzen|epyc|threadripper|celeron|pentium|atom|snapdragon|apple m\d|m[1-5](\s(pro|max|ultra))?$)/i;

function looksLikeSerial(value: string): number {
  const text = value.trim();
  if (!SERIAL_LIKE.test(text) || DATE_LIKE.test(text)) return 0;
  const hasDigit = /\d/.test(text);
  const hasLetter = /[a-z]/i.test(text);
  if (/^\d+(\.\d+)?\s*(gb|tb|mb)$/i.test(text)) return 0;
  if (hasDigit && hasLetter) return 1;
  return hasDigit && text.length >= 8 ? 0.7 : 0;
}

function specKindCount(value: string): number {
  const specs = parseSpecs(value);
  return [specs.cpu, specs.ramGb, specs.storage, specs.screenInches].filter(Boolean).length;
}

export const FIELD_DEFINITIONS: Record<MappableRole, FieldDefinition> = {
  assetType: {
    label: "Asset type",
    synonyms: ["type", "device type", "asset type", "category", "asset category", "class", "asset class", "kind",
      "equipment type", "form factor", "hardware type", "device category", "item type", "typ", "geratetyp", "geraetetyp",
      "categorie"],
    // "RAM Type", "Disk Type": the type of a spec, not of the asset.
    excludes: ["ram", "memory", "disk", "storage", "drive", "ssd", "hdd", "cpu", "processor"],
    content: (v) => (findTypeWord(v) && v.trim().split(/\s+/).length <= 3 ? 1 : 0),
  },
  manufacturer: {
    label: "Manufacturer",
    synonyms: ["manufacturer", "make", "brand", "vendor", "mfr", "mfg", "maker", "oem", "manufacturer name", "hersteller",
      "marque", "fabricant", "constructeur"],
    content: (v) => (canonicalBrand(v) ? 1 : 0),
  },
  model: {
    label: "Model",
    synonyms: ["model", "model name", "model no", "model number", "product", "product name", "model description",
      "modell", "modele"],
    excludes: ["cpu", "processor"],
    content: (v) => (findFamily(v) ? 0.8 : /[a-z]/i.test(v) && /\d/.test(v) && v.length <= 40 ? 0.3 : 0),
  },
  serial: {
    label: "Serial number",
    synonyms: ["serial", "serial no", "serial number", "s n", "sn", "serial num", "service tag", "svc tag",
      "serialnumber", "serial nr", "seriennummer", "numero de serie", "no de serie", "n de serie"],
    excludes: ["asset tag", "asset id", "asset no", "asset number", "asset code", "inventory no", "inventory number",
      "inventory id"],
    content: looksLikeSerial,
  },
  cpu: {
    label: "CPU",
    synonyms: ["cpu", "processor", "proc", "chip", "cpu model", "processor type", "processor model", "prozessor",
      "processeur"],
    content: (v) => (CPU_HINT.test(v) ? 1 : 0),
  },
  ram: {
    label: "RAM",
    synonyms: ["ram", "memory", "mem", "installed memory", "physical memory", "ram size", "memory size", "installed ram",
      "arbeitsspeicher", "memoire", "memoire vive"],
    excludes: ["storage", "disk"],
    content: (v) => {
      if (/ssd|hdd|nvme|tb\b/i.test(v) || NUMBER_RANGE.test(v)) return 0;
      const ram = parseRam(v);
      return ram ? ram.confidence : 0;
    },
  },
  storage: {
    label: "Storage",
    synonyms: ["storage", "disk", "hdd", "ssd", "hard drive", "hard disk", "drive", "disk size", "storage capacity",
      "capacity", "hdd ssd", "disk space", "storage size", "festplatte", "disque", "disque dur", "stockage",
      "speicherplatz"],
    content: (v) => {
      if (NUMBER_RANGE.test(v)) return 0;
      const storage = parseStorage(v);
      if (!storage) return 0;
      return storage.value.media || /tb/i.test(v) ? 1 : 0.5;
    },
  },
  screen: {
    label: "Screen size",
    synonyms: ["screen", "screen size", "display", "display size", "monitor size", "diagonal", "lcd", "panel size",
      "bildschirm", "bildschirmgrosse", "ecran", "taille ecran", "diagonale"],
    content: (v) => {
      const screen = parseScreen(v);
      return screen ? (screen.confidence === 1 ? 1 : 0.4) : 0;
    },
  },
  description: {
    label: "Description (parsed)",
    synonyms: ["description", "item description", "equipment", "item", "specs", "spec", "specification",
      "specifications", "configuration", "config", "details", "asset description", "hardware", "product description",
      "device", "computer", "machine"],
    multiple: true,
    content: (v) => {
      const kinds = specKindCount(v);
      if (kinds >= 2) return 1;
      return kinds === 1 || (findFamily(v) && v.split(/\s+/).length >= 3) ? 0.5 : 0;
    },
  },
  assetTag: {
    label: "Asset tag",
    synonyms: ["asset tag", "asset id", "asset no", "asset number", "tag", "tag no", "inventory no", "inventory number",
      "inventory id", "asset", "it tag", "asset code", "id"],
    excludes: ["service"],
    content: (v) => (/^[a-z]{1,6}[-_]?\d{2,}$/i.test(v.trim()) ? 0.6 : 0),
  },
  hostname: { label: "Hostname", synonyms: ["hostname", "host name", "computer name", "machine name", "pc name", "host"] },
  assignedTo: {
    label: "Assigned to",
    synonyms: ["assigned to", "user", "owner", "employee", "assignee", "custodian", "staff", "used by", "user name",
      "assigned user", "username"],
  },
  location: { label: "Location", synonyms: ["location", "site", "office", "room", "building", "city", "branch"] },
  department: {
    label: "Department",
    synonyms: ["department", "dept", "cost centre", "cost center", "team", "division", "business unit", "bu"],
  },
  purchaseDate: {
    label: "Purchase date",
    synonyms: ["purchased", "purchase date", "date purchased", "acquired", "acquisition date", "bought", "purchase",
      "invoice date", "in service date"],
    content: (v) => (DATE_LIKE.test(v.trim()) || /^\d{5}$/.test(v.trim()) ? 1 : 0),
  },
  notes: { label: "Notes", synonyms: ["notes", "note", "comments", "comment", "remarks", "remark"], multiple: true },
  // Header-only: a column of words is never guessed as status. Not "state", which is a region in address exports.
  status: {
    label: "Status",
    synonyms: ["status", "asset status", "device status", "lifecycle", "lifecycle status", "statut", "etat", "zustand"],
  },
};

export const MAPPABLE_ROLES = Object.keys(FIELD_DEFINITIONS) as MappableRole[];

export function roleLabel(role: ColumnRole): string {
  return role === "ignore" ? "Ignore" : FIELD_DEFINITIONS[role].label;
}

/** "Serial #" → "serial no", "S/N" → "s n", "RAM (GB)" → "ram gb", "Écran" → "ecran". */
export function normaliseHeader(header: string): string {
  return foldAccents(header)
    .replace(/#/g, " no ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Optimal-string-alignment distance: Levenshtein plus adjacent transpositions ("memroy"). */
function editDistance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[a.length][b.length];
}

function similarity(a: string, b: string): number {
  const longest = Math.max(a.length, b.length);
  return longest === 0 ? 1 : 1 - editDistance(a, b) / longest;
}

function containsPhrase(header: string, phrase: string): boolean {
  return ` ${header} `.includes(` ${phrase} `);
}

/** How well a header names a role: 1 exact, 0.85 contains the phrase, ≤0.7 fuzzy (typos), 0 none. */
export function headerScore(header: string, role: MappableRole, { fuzzy = true } = {}): number {
  const normalised = normaliseHeader(header);
  if (!normalised) return 0;
  const definition = FIELD_DEFINITIONS[role];
  if (definition.excludes?.some((phrase) => containsPhrase(normalised, phrase))) return 0;
  let best = 0;
  for (const synonym of definition.synonyms) {
    if (normalised === synonym) return 1;
    if (containsPhrase(normalised, synonym)) best = Math.max(best, 0.85);
    else if (fuzzy && synonym.length >= 4) {
      const whole = similarity(normalised, synonym);
      const perWord = Math.max(...normalised.split(" ").map((word) => similarity(word, synonym)));
      const fuzzy = Math.max(whole, perWord);
      if (fuzzy >= 0.8) best = Math.max(best, 0.7 * fuzzy);
    }
  }
  return best;
}

const SPEC_ROLES: MappableRole[] = ["cpu", "ram", "storage", "screen", "manufacturer", "model"];

/** "CPU / RAM / Disk" names several spec fields → a combined column to parse. */
export function isCombinedHeader(header: string): boolean {
  return SPEC_ROLES.filter((role) => headerScore(header, role, { fuzzy: false }) >= 0.85).length >= 2;
}

export function contentScore(values: string[], role: MappableRole): number | null {
  const test = FIELD_DEFINITIONS[role].content;
  const filled = values.filter((value) => !isNullish(value));
  if (!test || filled.length === 0) return null;
  return filled.reduce((sum, value) => sum + test(value), 0) / filled.length;
}
