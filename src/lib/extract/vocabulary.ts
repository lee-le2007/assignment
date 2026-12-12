import type { AssetType } from "./types";

/** Canonical manufacturer name → lowercase aliases (matched as whole words). */
const BRANDS: Record<string, string[]> = {
  Dell: ["dell", "dell inc", "dell technologies", "dell emc"],
  HP: ["hp", "hewlett-packard", "hewlett packard", "hp inc"],
  HPE: ["hpe", "hewlett packard enterprise"],
  Lenovo: ["lenovo", "ibm lenovo"],
  Apple: ["apple", "apple inc"],
  Microsoft: ["microsoft", "msft"],
  ASUS: ["asus", "asustek"],
  Acer: ["acer"],
  Intel: ["intel"],
  Samsung: ["samsung"],
  Toshiba: ["toshiba", "dynabook"],
  Fujitsu: ["fujitsu"],
  Supermicro: ["supermicro", "super micro"],
  Cisco: ["cisco"],
  Synology: ["synology"],
  QNAP: ["qnap"],
  NetApp: ["netapp"],
  Logitech: ["logitech"],
  LG: ["lg"],
  MSI: ["msi"],
  Gigabyte: ["gigabyte"],
  Razer: ["razer"],
  Google: ["google"],
  Panasonic: ["panasonic"],
  Huawei: ["huawei"],
  Ubiquiti: ["ubiquiti", "unifi"],
  Netgear: ["netgear"],
  BenQ: ["benq"],
  ViewSonic: ["viewsonic"],
  Philips: ["philips"],
  AOC: ["aoc"],
  Brother: ["brother"],
  Canon: ["canon"],
  Epson: ["epson"],
  Xerox: ["xerox"],
};

/**
 * Product families that identify both a manufacturer and an asset type.
 * Order matters: more specific patterns first ("surface laptop" before "surface").
 */
const FAMILIES: Array<{ pattern: RegExp; manufacturer: string; type: AssetType }> = [
  { pattern: /\blatitude\b/i, manufacturer: "Dell", type: "laptop" },
  { pattern: /\bxps\b/i, manufacturer: "Dell", type: "laptop" },
  { pattern: /\binspiron\b/i, manufacturer: "Dell", type: "laptop" },
  { pattern: /\bvostro\b/i, manufacturer: "Dell", type: "laptop" },
  { pattern: /\balienware\b/i, manufacturer: "Dell", type: "laptop" },
  { pattern: /\boptiplex\b/i, manufacturer: "Dell", type: "desktop" },
  { pattern: /\bprecision\b/i, manufacturer: "Dell", type: "workstation" },
  { pattern: /\bpoweredge\b/i, manufacturer: "Dell", type: "server" },
  { pattern: /\bthinkpad\b/i, manufacturer: "Lenovo", type: "laptop" },
  { pattern: /\bideapad\b/i, manufacturer: "Lenovo", type: "laptop" },
  { pattern: /\byoga\b/i, manufacturer: "Lenovo", type: "laptop" },
  { pattern: /\blegion\b/i, manufacturer: "Lenovo", type: "laptop" },
  { pattern: /\bthinkcentre\b/i, manufacturer: "Lenovo", type: "desktop" },
  { pattern: /\bthinkstation\b/i, manufacturer: "Lenovo", type: "workstation" },
  { pattern: /\bthinksystem\b/i, manufacturer: "Lenovo", type: "server" },
  { pattern: /\belitebook\b/i, manufacturer: "HP", type: "laptop" },
  { pattern: /\bprobook\b/i, manufacturer: "HP", type: "laptop" },
  { pattern: /\bzbook\b/i, manufacturer: "HP", type: "laptop" },
  { pattern: /\bspectre\b/i, manufacturer: "HP", type: "laptop" },
  { pattern: /\bprodesk\b/i, manufacturer: "HP", type: "desktop" },
  { pattern: /\belitedesk\b/i, manufacturer: "HP", type: "desktop" },
  { pattern: /\bz[2468]\b/i, manufacturer: "HP", type: "workstation" },
  { pattern: /\bproliant\b/i, manufacturer: "HPE", type: "server" },
  { pattern: /\bmacbook\b/i, manufacturer: "Apple", type: "laptop" },
  { pattern: /\bimac\b/i, manufacturer: "Apple", type: "desktop" },
  { pattern: /\bmac\s?mini\b/i, manufacturer: "Apple", type: "desktop" },
  { pattern: /\bmac\s?studio\b/i, manufacturer: "Apple", type: "desktop" },
  { pattern: /\bmac\s?pro\b/i, manufacturer: "Apple", type: "workstation" },
  { pattern: /\bipad\b/i, manufacturer: "Apple", type: "tablet" },
  { pattern: /\bsurface\s+(laptop|book)\b/i, manufacturer: "Microsoft", type: "laptop" },
  { pattern: /\bsurface\s+studio\b/i, manufacturer: "Microsoft", type: "desktop" },
  { pattern: /\bsurface\b/i, manufacturer: "Microsoft", type: "tablet" },
  { pattern: /\bexpertbook\b/i, manufacturer: "ASUS", type: "laptop" },
  { pattern: /\bzenbook\b/i, manufacturer: "ASUS", type: "laptop" },
  { pattern: /\bvivobook\b/i, manufacturer: "ASUS", type: "laptop" },
  { pattern: /\btravelmate\b/i, manufacturer: "Acer", type: "laptop" },
  { pattern: /\baspire\b/i, manufacturer: "Acer", type: "laptop" },
  { pattern: /\bveriton\b/i, manufacturer: "Acer", type: "desktop" },
  { pattern: /\bnuc\b/i, manufacturer: "Intel", type: "desktop" },
  { pattern: /\bprimergy\b/i, manufacturer: "Fujitsu", type: "server" },
  { pattern: /\bucs\b/i, manufacturer: "Cisco", type: "server" },
  { pattern: /\b(ds|rs)\d{3,4}\+?/i, manufacturer: "Synology", type: "storage" },
  { pattern: /\bchromebook\b/i, manufacturer: "", type: "laptop" },
];

/** Words that name an asset type. Checked against whole words / phrases, most specific first. */
const TYPE_WORDS: Array<{ pattern: RegExp; type: AssetType }> = [
  { pattern: /\b(2-in-1|2 in 1|tablets?|ipad)\b/i, type: "tablet" },
  { pattern: /\b(laptop|notebook|ultrabook|chromebook|macbook)s?\b/i, type: "laptop" },
  { pattern: /\bworkstations?\b/i, type: "workstation" },
  { pattern: /\b(rack server|blade|servers?|hypervisor|esxi host)\b/i, type: "server" },
  { pattern: /\b(nas|san|storage array|storage)\b/i, type: "storage" },
  {
    pattern: /\b(desktops?|desktop pc|pc|tower|sff|small form factor|mini pc|micro pc|all-in-one|aio|thin client)\b/i,
    type: "desktop",
  },
  { pattern: /\b(monitors?|displays?|screens?|tv)\b/i, type: "monitor" },
  {
    pattern:
      /\b(keyboards?|mouse|mice|dock|docking station|headsets?|webcams?|printers?|scanners?|speakers?|peripherals?)\b/i,
    type: "peripheral",
  },
  { pattern: /\b(switch|router|firewall|access point|wap|modem)\b/i, type: "network" },
  { pattern: /\b(phones?|mobile|iphone|smartphone|handset)\b/i, type: "phone" },
];

/**
 * French and German type names, matched against the whole (accent-folded) cell only: "portable" alone is a
 * laptop, but "portable SSD" is not, so these are not free-text type words.
 */
const LOCAL_TYPE_NAMES: ReadonlyMap<string, AssetType> = new Map<string, AssetType>([
  ["portable", "laptop"],
  ["ordinateur portable", "laptop"],
  ["pc portable", "laptop"],
  ["ordinateur fixe", "desktop"],
  ["pc fixe", "desktop"],
  ["serveur", "server"],
  ["tablette", "tablet"],
  ["ecran", "monitor"],
  ["bildschirm", "monitor"],
  ["imprimante", "peripheral"],
  ["drucker", "peripheral"],
  ["telephone", "phone"],
  ["handy", "phone"],
]);

/** Type named by a whole cell in French or German ("Écran" → monitor), given the accent-folded cell. */
export function localTypeName(foldedCell: string): AssetType | null {
  return LOCAL_TYPE_NAMES.get(foldedCell) ?? null;
}

const COMPUTER_TYPES: ReadonlySet<AssetType> = new Set(["laptop", "desktop", "workstation", "server", "tablet"]);
const NON_COMPUTER_TYPES: ReadonlySet<AssetType> = new Set(["monitor", "peripheral", "network", "phone"]);

/** true = computer, false = clearly not one, null = cannot tell (storage appliance, unknown). */
export function isComputerType(type: AssetType | null): boolean | null {
  if (type === null) return null;
  if (COMPUTER_TYPES.has(type)) return true;
  if (NON_COMPUTER_TYPES.has(type)) return false;
  return null;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const BRAND_MATCHERS = Object.entries(BRANDS)
  .flatMap(([canonical, aliases]) => aliases.map((alias) => ({ canonical, alias })))
  .map(({ canonical, alias }) => ({
    canonical,
    regex: new RegExp(`(^|[^a-z0-9])${escapeRegExp(alias)}(?![a-z0-9])`, "i"),
  }));

export interface TextMatch {
  index: number;
  length: number;
}

export interface BrandMatch extends TextMatch {
  canonical: string;
}

/** First brand mentioned in the text (earliest position; longest alias on ties). */
export function findBrand(text: string): BrandMatch | null {
  let best: BrandMatch | null = null;
  for (const { canonical, regex } of BRAND_MATCHERS) {
    const match = regex.exec(text);
    if (!match) continue;
    const index = match.index + match[1].length;
    const length = match[0].length - match[1].length;
    if (!best || index < best.index || (index === best.index && length > best.length)) {
      best = { canonical, index, length };
    }
  }
  return best;
}

/** Canonical brand when the whole value is a brand name ("hewlett-packard" → "HP"). */
export function canonicalBrand(value: string): string | null {
  const trimmed = value
    .trim()
    .replace(/[\s,]+(inc|corp|corporation|co|ltd|limited|llc|gmbh|plc)\.?$/i, "")
    .replace(/[.,]+$/, "");
  const match = findBrand(trimmed);
  return match && match.index === 0 && match.length === trimmed.length ? match.canonical : null;
}

export function findFamily(text: string): { manufacturer: string; type: AssetType } | null {
  const hit = FAMILIES.find((family) => family.pattern.test(text));
  return hit ? { manufacturer: hit.manufacturer, type: hit.type } : null;
}

export interface TypeWordMatch extends TextMatch {
  type: AssetType;
}

/** The type word that appears first in the text ("WD19 dock for Latitude laptops" → peripheral). */
export function findTypeWord(text: string): TypeWordMatch | null {
  let best: TypeWordMatch | null = null;
  for (const { pattern, type } of TYPE_WORDS) {
    const match = pattern.exec(text);
    if (match && (!best || match.index < best.index)) best = { type, index: match.index, length: match[0].length };
  }
  return best;
}
