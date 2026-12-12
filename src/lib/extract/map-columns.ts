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

interface Candidate {
  column: number;
  role: MappableRole;
  score: number;
  reason: string;
  /** The header itself names this role (score ≥ 0.85), as opposed to content-only or a fuzzy match. */
  namedByHeader: boolean;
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
    };
  }
  if (c === null || c === 0 || !CONTENT_ONLY_ROLES.has(role)) return null;
  const score = hasHeaderRow ? c * UNKNOWN_HEADER_DISCOUNT : c;
  const headerNote = hasHeaderRow ? `header "${header}" not recognised; ` : "no header; ";
  return { column: -1, role, score, reason: `${headerNote}${percent(c)} of values look like ${label}`, namedByHeader: false };
}

function columnValues(sheet: RawSheet, location: TableLocation, column: number, limit = SAMPLE_ROWS): string[] {
  return sheet.rows
    .slice(location.firstDataRow, location.endRow)
    .map((row) => row[column] ?? "")
    .filter((value) => value !== "")
    .slice(0, limit);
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

  headers.forEach((header, column) => {
    const values = valuesByColumn[column];
    if (values.every(isNullish) && !header) return;
    const columnCandidates = MAPPABLE_ROLES.map((role) => scoreColumn(header, values, role, hasHeaderRow)).filter(
      (candidate): candidate is Candidate => candidate !== null && candidate.score >= MAPPING_THRESHOLD,
    );
    // A header that names a field outranks a content-only guess at another one ("Total storage" = 476 GB is not RAM).
    const named = columnCandidates.some((candidate) => candidate.namedByHeader);
    for (const candidate of columnCandidates) {
      if (!named || candidate.namedByHeader) candidates.push({ ...candidate, column });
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

  return headers.map((header, column) => {
    const hit = assigned.get(column);
    const samples = valuesByColumn[column].slice(0, 3);
    if (!hit) {
      return { columnIndex: column, header, role: "ignore", confidence: 0, reason: "no field matched", samples };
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

/** Re-assign one column by hand. A single-valued role moves off any column that had it. */
export function overrideMapping(mapping: ColumnMapping[], column: number, role: ColumnRole): ColumnMapping[] {
  const exclusive = role !== "ignore" && !FIELD_DEFINITIONS[role].multiple;
  return mapping.map((entry) => {
    if (entry.columnIndex === column) {
      return { ...entry, role, confidence: 1, reason: "set by you" };
    }
    if (exclusive && entry.role === role) {
      return { ...entry, role: "ignore", confidence: 0, reason: `"${role}" moved to another column` };
    }
    return entry;
  });
}
