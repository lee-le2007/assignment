import type { MappableRole } from "../extract/field-dictionary";
import { LOW_CONFIDENCE } from "../extract/quality";
import type { ColumnMapping, ColumnRole } from "../extract/types";
import { SUGGEST_LIMITS, type SuggestColumn, type SuggestRequest, type Suggestion } from "./contract";

/** Columns that identify a machine or a person. Their values are never sent, whatever their confidence. */
const NEVER_SEND: ReadonlySet<ColumnRole> = new Set<ColumnRole>(["serial", "assignedTo", "hostname", "assetTag"]);

export function isAiAssistOn(flag: string | undefined): boolean {
  return flag === "on";
}

/** Set at build time: only the dev build turns it on (scripts/deploy.sh). */
export const AI_ASSIST_ENABLED = isAiAssistOn(process.env.NEXT_PUBLIC_AI_ASSIST);

function holdsPersonalValues(entry: ColumnMapping): boolean {
  return NEVER_SEND.has(entry.role) || (entry.unread?.kind === "role-taken" && NEVER_SEND.has(entry.unread.role));
}

/** Columns the rules left unread, unmapped or unsure about, minus anything that may hold serials or names. */
export function eligibleColumns(mapping: ColumnMapping[]): ColumnMapping[] {
  return mapping.filter((entry) => {
    if (holdsPersonalValues(entry) || entry.samples.length === 0) return false;
    // Confidence 1 means the user set the field by hand, "ignore" included: their decision stands.
    if (entry.confidence >= 1) return false;
    if (entry.role === "ignore") return true;
    return entry.confidence < LOW_CONFIDENCE;
  });
}

function clip(text: string): string {
  return text.slice(0, SUGGEST_LIMITS.cellChars);
}

/** Exactly what will be sent for the chosen columns; the preview shows this same object. */
export function buildSuggestRequest(mapping: ColumnMapping[], chosen: ReadonlySet<number>): SuggestRequest {
  const columns = eligibleColumns(mapping)
    .filter((entry) => chosen.has(entry.columnIndex))
    .slice(0, SUGGEST_LIMITS.columns)
    .map((entry) => ({
      columnIndex: entry.columnIndex,
      header: clip(entry.header),
      samples: entry.samples.slice(0, SUGGEST_LIMITS.samples).map(clip),
    }));
  const asked = new Set(columns.map((column) => column.columnIndex));
  const taken = mapping.flatMap((entry): MappableRole[] =>
    asked.has(entry.columnIndex) || entry.role === "ignore" ? [] : [entry.role],
  );
  const takenRoles = [...new Set(taken)];
  return { columns, takenRoles };
}

/** Size of the request body in bytes, for the server's limit (non-Latin text takes several bytes a character). */
export function requestBytes(request: SuggestRequest): number {
  return new TextEncoder().encode(JSON.stringify(request)).length;
}

/**
 * True while every asked column still has the header and samples that were sent. A re-uploaded file with different
 * content makes earlier suggestions meaningless; accepting one does not (it changes the field, not the values).
 */
export function stillDescribes(columns: SuggestColumn[], mapping: ColumnMapping[]): boolean {
  return columns.every((column) => {
    const entry = mapping.find((candidate) => candidate.columnIndex === column.columnIndex);
    if (!entry || clip(entry.header) !== column.header) return false;
    const samples = entry.samples.slice(0, SUGGEST_LIMITS.samples).map(clip);
    return samples.length === column.samples.length && samples.every((sample, i) => sample === column.samples[i]);
  });
}

/** Suggestions worth showing: a real field, different from what the column uses now. */
export function usefulSuggestions(suggestions: Suggestion[], mapping: ColumnMapping[]): Suggestion[] {
  return suggestions.filter((suggestion) => {
    const current = mapping.find((entry) => entry.columnIndex === suggestion.columnIndex);
    return current !== undefined && suggestion.role !== "ignore" && suggestion.role !== current.role;
  });
}
