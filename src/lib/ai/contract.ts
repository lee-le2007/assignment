import { MAPPABLE_ROLES, type MappableRole } from "../extract/field-dictionary";
import type { ColumnRole } from "../extract/types";

/** The shape of POST /api/suggest-mapping, shared by the browser and the Lambda so both validate the same way. */

export const SUGGEST_LIMITS = { columns: 30, samples: 5, cellChars: 80, bodyBytes: 16 * 1024, reasonChars: 200 } as const;

export interface SuggestColumn {
  columnIndex: number;
  header: string;
  samples: string[];
}

export interface SuggestRequest {
  columns: SuggestColumn[];
  /** Fields other columns already provide, so the model does not propose them again. */
  takenRoles: MappableRole[];
}

export interface Suggestion {
  columnIndex: number;
  /** `ignore` means the model could not tell either. */
  role: ColumnRole;
  reason: string;
}

const SUGGESTABLE_ROLES: readonly ColumnRole[] = ["ignore", ...MAPPABLE_ROLES];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isMappableRole(value: unknown): value is MappableRole {
  return typeof value === "string" && (MAPPABLE_ROLES as readonly string[]).includes(value);
}

function isSuggestableRole(value: unknown): value is ColumnRole {
  return typeof value === "string" && (SUGGESTABLE_ROLES as readonly string[]).includes(value);
}

function isColumnIndex(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value < 10_000;
}

function isShortText(value: unknown): value is string {
  return typeof value === "string" && value.length <= SUGGEST_LIMITS.cellChars;
}

function parseColumn(value: unknown): SuggestColumn | null {
  if (!isRecord(value) || !isColumnIndex(value.columnIndex) || !isShortText(value.header)) return null;
  const { samples } = value;
  if (!Array.isArray(samples) || samples.length > SUGGEST_LIMITS.samples || !samples.every(isShortText)) return null;
  return { columnIndex: value.columnIndex, header: value.header, samples };
}

/** Null when anything is missing, oversized or of the wrong type: the request is rejected whole. */
export function parseSuggestRequest(value: unknown): SuggestRequest | null {
  if (!isRecord(value) || !Array.isArray(value.columns) || !Array.isArray(value.takenRoles)) return null;
  if (value.columns.length === 0 || value.columns.length > SUGGEST_LIMITS.columns) return null;
  const columns = value.columns.map(parseColumn);
  if (columns.some((column) => column === null)) return null;
  if (new Set(columns.map((column) => column?.columnIndex)).size !== columns.length) return null;
  if (!value.takenRoles.every(isMappableRole)) return null;
  return { columns: columns.filter((column) => column !== null), takenRoles: value.takenRoles };
}

/**
 * Keeps the suggestions that name a column that was asked about and a known field; drops the rest.
 * Null when the reply is not the expected shape at all.
 */
export function parseSuggestions(value: unknown, askedColumns: ReadonlySet<number>): Suggestion[] | null {
  if (!isRecord(value) || !Array.isArray(value.suggestions)) return null;
  const seen = new Set<number>();
  const suggestions: Suggestion[] = [];
  for (const item of value.suggestions) {
    if (!isRecord(item) || !isColumnIndex(item.columnIndex) || !isSuggestableRole(item.role)) continue;
    if (!askedColumns.has(item.columnIndex) || seen.has(item.columnIndex)) continue;
    seen.add(item.columnIndex);
    const reason = typeof item.reason === "string" ? item.reason.slice(0, SUGGEST_LIMITS.reasonChars) : "";
    suggestions.push({ columnIndex: item.columnIndex, role: item.role, reason });
  }
  return suggestions;
}

/** JSON schema the model's reply must follow (structured output). */
export const SUGGESTIONS_SCHEMA = {
  type: "object",
  properties: {
    suggestions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          columnIndex: { type: "integer" },
          role: { type: "string", enum: SUGGESTABLE_ROLES },
          reason: { type: "string" },
        },
        required: ["columnIndex", "role", "reason"],
        additionalProperties: false,
      },
    },
  },
  required: ["suggestions"],
  additionalProperties: false,
} as const;
