"use client";

import { MAPPABLE_ROLES, roleLabel } from "@/lib/extract/field-dictionary";
import type { ColumnMapping, ColumnRole } from "@/lib/extract/types";
import { ConfidenceBadge } from "./ConfidenceBadge";

const ROLE_OPTIONS: ColumnRole[] = ["ignore", ...MAPPABLE_ROLES];

interface MappingEditorProps {
  mapping: ColumnMapping[];
  onChange: (column: number, role: ColumnRole) => void;
}

function columnLetter(index: number): string {
  let letters = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
  return letters;
}

export function MappingEditor({ mapping, onChange }: MappingEditorProps) {
  return (
    <div className="overflow-x-auto">
      <p className="mb-2 text-xs text-slate-600">
        Wrong guess? Pick the right field and the table below updates. “Description (parsed)” pulls make, model and
        specs out of free text.
      </p>
      <table className="w-full text-left text-xs">
        <thead className="text-slate-500">
          <tr>
            <th className="py-1 pr-3 font-medium">Column</th>
            <th className="py-1 pr-3 font-medium">Sample values</th>
            <th className="py-1 pr-3 font-medium">Used as</th>
            <th className="py-1 pr-3 font-medium">Confidence</th>
            <th className="py-1 font-medium">Why</th>
          </tr>
        </thead>
        <tbody>
          {mapping.map((entry) => (
            <tr key={entry.columnIndex} className="border-t border-slate-100 align-top">
              <td className="py-1.5 pr-3">
                <span className="mr-1 font-mono text-slate-400">{columnLetter(entry.columnIndex)}</span>
                {entry.header || <span className="text-slate-400">(no header)</span>}
              </td>
              <td className="max-w-xs py-1.5 pr-3 text-slate-600">
                {entry.samples.length > 0 ? entry.samples.join(" · ") : <span className="text-slate-400">empty</span>}
              </td>
              <td className="py-1.5 pr-3">
                <select
                  aria-label={`Field for column ${entry.header || columnLetter(entry.columnIndex)}`}
                  value={entry.role}
                  onChange={(event) => {
                    const role = ROLE_OPTIONS.find((option) => option === event.target.value);
                    if (role) onChange(entry.columnIndex, role);
                  }}
                  className="rounded border border-slate-300 bg-white px-1.5 py-0.5"
                >
                  {ROLE_OPTIONS.map((role) => (
                    <option key={role} value={role}>
                      {roleLabel(role)}
                    </option>
                  ))}
                </select>
              </td>
              <td className="py-1.5 pr-3">{entry.role !== "ignore" && <ConfidenceBadge value={entry.confidence} />}</td>
              <td className="py-1.5 text-slate-500">{entry.reason}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
