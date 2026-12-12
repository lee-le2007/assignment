import type { ColumnMapping, ColumnRole, RawSheet, TableLocation } from "./types";
import { CORE_FIELDS } from "./types";
import {
  contentScore,
  FIELD_DEFINITIONS,
  headerScore,
  isCombinedHeader,
  MAPPABLE_ROLES,
  type MappableRole,
} from "./field-dictionary";
import { columnLetter } from "./column-letter";
import { headerTexts } from "./locate-table";
import { isNullish } from "./normalise";

/** Below this a column is left unmapped (the user can still map it by hand). */
export const MAPPING_THRESHOLD = 0.35;
/** Header weight when both header and content evidence exist. */
const HEADER_WEIGHT = 0.6;
/** A header we don't recognise is weak evidence against its content, so content-only scores are discounted. */
const UNKNOWN_HEADER_DISCOUNT = 0.8;
const SAMPLE_ROWS = 50;

const CONTENT_ONLY_ROLES: ReadonlySet<MappableRole> = new Set<MappableRole>([...CORE_FIELDS, "description"]);
/** Fields whose values need a unit: "16" alone could be any of them. */
const SIZE_ROLES: ReadonlySet<MappableRole> = new Set<MappableRole>(["ram", "storage", "screen"]);
const BARE_NUMBER = /^\d+(?:[.,]\d+)?$/;
const BARE_NUMBER_REASON = "numbers without a unit: choose RAM, storage or screen size";

interface Candidate {
  column: number;
  role: MappableRole;
  score: number;
  reason: string;
  /** The header itself names this role (score ≥ 0.85), as opposed to content-only or a fuzzy match. */
  namedByHeader: boolean;
  /** The header gave no evidence for this role (or there is no header): the guess rests on the values alone. */
  contentOnly: boolean;
}

function percent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

function scoreColumn(header: string, values: string[], role: MappableRole, hasHeaderRow: boolean): Candidate | null {
  const h = role === "description" && isCombinedHeader(header) ? 0.95 : headerScore(header, role);
  const c = contentScore(values, role);
  const label = FIELD_DEFINITIONS[role].label.toLowerCase();

  if (h > 0) {
    // Header-only fields, or a column with no usable values: the header is all we have.
    const score = c === null ? h : HEADER_WEIGHT * h + (1 - HEADER_WEIGHT) * c;
    const contentNote = c === null ? "" : `; ${percent(c)} of values look like ${label}`;
    return {
      column: -1,
      role,
      score,
      reason: `header "${header}" matches ${label}${contentNote}`,
      namedByHeader: h >= 0.85,
      contentOnly: false,
    };
  }
  if (c === null || c === 0 || !CONTENT_ONLY_ROLES.has(role)) return null;
  const score = hasHeaderRow ? c * UNKNOWN_HEADER_DISCOUNT : c;
  const headerNote = hasHeaderRow ? `header "${header}" not recognised; ` : "no header; ";
  return {
    column: -1,
    role,
    score,
    reason: `${headerNote}${percent(c)} of values look like ${label}`,
    namedByHeader: false,
    contentOnly: true,
  };
}

function columnValues(sheet: RawSheet, location: TableLocation, column: number, limit = SAMPLE_ROWS): string[] {
  return sheet.rows
    .slice(location.firstDataRow, location.endRow)
    .map((row) => row[column] ?? "")
    .filter((value) => value !== "")
    .slice(0, limit);
}

/** A size field won only because the column holds numbers, with no unit and no header to say which size. */
function isBareNumberGuess(candidate: Candidate, values: string[]): boolean {
  if (!candidate.contentOnly || !SIZE_ROLES.has(candidate.role)) return false;
  const filled = values.filter((value) => !isNullish(value));
  return filled.length > 0 && filled.every((value) => BARE_NUMBER.test(value.trim()));
}

function fieldLabel(role: MappableRole): string {
  return FIELD_DEFINITIONS[role].label;
}

/**
 * Guess a role for every column. All (column, role) pairs are scored, then assigned greedily from
 * the best score down so each single-valued role goes to the column with the strongest evidence.
 */
export function mapColumns(sheet: RawSheet, location: TableLocation): ColumnMapping[] {
  const headers = headerTexts(sheet, location);
  const hasHeaderRow = location.headerRow !== null;
  const candidates: Candidate[] = [];
  const valuesByColumn = headers.map((_, column) => columnValues(sheet, location, column));
  const namedByColumn = new Map<number, Candidate[]>();

  headers.forEach((header, column) => {
    const values = valuesByColumn[column];
    if (values.every(isNullish) && !header) return;
    const columnCandidates = MAPPABLE_ROLES.map((role) => scoreColumn(header, values, role, hasHeaderRow)).filter(
      (candidate): candidate is Candidate => candidate !== null && candidate.score >= MAPPING_THRESHOLD,
    );
    // A header that names a field outranks a content-only guess at another one ("Total storage" = 476 GB is not RAM).
    const named = columnCandidates.filter((candidate) => candidate.namedByHeader).map((candidate) => ({ ...candidate, column }));
    namedByColumn.set(column, named);
    for (const candidate of columnCandidates) {
      if (named.length === 0 || candidate.namedByHeader) candidates.push({ ...candidate, column });
    }
  });

  candidates.sort((a, b) => b.score - a.score || a.column - b.column);
  const assigned = new Map<number, Candidate>();
  const takenRoles = new Set<MappableRole>();
  for (const candidate of candidates) {
    if (assigned.has(candidate.column)) continue;
    if (takenRoles.has(candidate.role) && !FIELD_DEFINITIONS[candidate.role].multiple) continue;
    assigned.set(candidate.column, candidate);
    takenRoles.add(candidate.role);
  }

  // Single-valued roles held by a real mapping; a bare-number reservation reads nothing, so it holds nothing.
  const holderByRole = new Map<MappableRole, Candidate>();
  for (const hit of assigned.values()) {
    if (!FIELD_DEFINITIONS[hit.role].multiple && !isBareNumberGuess(hit, valuesByColumn[hit.column])) {
      holderByRole.set(hit.role, hit);
    }
  }

  /** A column whose own header names a field another column already reads, and that has values of its own. */
  function takenBy(column: number): Candidate | null {
    const named = [...(namedByColumn.get(column) ?? [])].sort((a, b) => b.score - a.score);
    const holder = named.map((candidate) => holderByRole.get(candidate.role)).find((hit) => hit && hit.column !== column);
    if (!holder) return null;
    const hasValues = columnValues(sheet, location, column, Infinity).some((value) => !isNullish(value));
    return hasValues ? holder : null;
  }

  return headers.map((header, column) => {
    const hit = assigned.get(column);
    const samples = valuesByColumn[column].slice(0, 3);
    if (!hit) {
      const holder = takenBy(column);
      if (!holder) {
        return { columnIndex: column, header, role: "ignore", confidence: 0, reason: "no field matched", samples };
      }
      return {
        columnIndex: column,
        header,
        role: "ignore",
        confidence: 0,
        reason: `"${fieldLabel(holder.role)}" already comes from column ${columnLetter(holder.column)} ("${headers[holder.column]}"); values here were not read`,
        samples,
        unread: { kind: "role-taken", role: holder.role },
      };
    }
    // The role stays taken in the pass above, so no weaker column is handed the same guess.
    if (isBareNumberGuess(hit, valuesByColumn[column])) {
      return {
        columnIndex: column,
        header,
        role: "ignore",
        confidence: 0,
        reason: BARE_NUMBER_REASON,
        samples,
        unread: { kind: "bare-number" },
      };
    }
    return {
      columnIndex: column,
      header,
      role: hit.role,
      confidence: Math.round(Math.min(1, hit.score) * 100) / 100,
      reason: hit.reason,
      samples,
    };
  });
}

/** Columns with values that are not read: a field taken by another column, or numbers without a unit. */
export function countUnread(mapping: ColumnMapping[]): number {
  return mapping.filter((entry) => entry.unread).length;
}

/** Re-assign one column by hand. A single-valued role moves off any column that had it. */
export function overrideMapping(mapping: ColumnMapping[], column: number, role: ColumnRole): ColumnMapping[] {
  const exclusive = role !== "ignore" && !FIELD_DEFINITIONS[role].multiple;
  const previous = mapping.find((entry) => entry.columnIndex === column)?.role;
  const freedRole = previous !== undefined && previous !== "ignore" && previous !== role ? previous : null;
  return mapping.map((entry) => {
    if (entry.columnIndex === column) {
      const { columnIndex, header, samples } = entry;
      return { columnIndex, header, samples, role, confidence: 1, reason: "set by you" };
    }
    if (exclusive && entry.role === role) {
      return { ...entry, role: "ignore", confidence: 0, reason: `"${role}" moved to another column` };
    }
    if (freedRole && entry.unread?.kind === "role-taken" && entry.unread.role === freedRole) {
      return { ...entry, reason: `"${fieldLabel(freedRole)}" is no longer used by another column; map this column to read it` };
    }
    return entry;
  });
}
