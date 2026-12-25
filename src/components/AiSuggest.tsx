"use client";

import { useEffect, useRef, useState } from "react";
import { requestSuggestions } from "@/lib/ai/client";
import type { SuggestColumn, Suggestion } from "@/lib/ai/contract";
import { buildSuggestRequest, eligibleColumns, stillDescribes, usefulSuggestions } from "@/lib/ai/suggest-mapping";
import { columnLetter } from "@/lib/extract/column-letter";
import { roleLabel } from "@/lib/extract/field-dictionary";
import type { ColumnMapping, ColumnRole } from "@/lib/extract/types";

type Phase =
  | { kind: "idle" }
  | { kind: "preview"; chosen: ReadonlySet<number> }
  | { kind: "sending" }
  | { kind: "result"; asked: SuggestColumn[]; suggestions: Suggestion[]; dismissed: ReadonlySet<number> }
  | { kind: "error"; message: string };

interface AiSuggestProps {
  mapping: ColumnMapping[];
  onAccept: (column: number, role: ColumnRole) => void;
}

function columnName(entry: { columnIndex: number; header: string }): string {
  return `${columnLetter(entry.columnIndex)}${entry.header ? ` (${entry.header})` : ""}`;
}

export function AiSuggest({ mapping, onAccept }: AiSuggestProps) {
  const [storedPhase, setPhase] = useState<Phase>({ kind: "idle" });
  // Suggestions for values that are no longer there (the file was re-uploaded with other content) are dropped.
  const phase: Phase =
    storedPhase.kind === "result" && !stillDescribes(storedPhase.asked, mapping) ? { kind: "idle" } : storedPhase;
  const latestMapping = useRef(mapping);
  const inFlight = useRef<AbortController | null>(null);

  useEffect(() => {
    latestMapping.current = mapping;
  }, [mapping]);
  useEffect(() => () => inFlight.current?.abort(), []);

  const eligible = eligibleColumns(mapping);
  if (phase.kind === "idle" && eligible.length === 0) return null;

  const send = async (chosen: ReadonlySet<number>) => {
    const request = buildSuggestRequest(mapping, chosen);
    const sentMapping = mapping;
    const controller = new AbortController();
    inFlight.current = controller;
    setPhase({ kind: "sending" });
    let outcome;
    try {
      outcome = await requestSuggestions(request, controller.signal);
    } catch {
      return; // Aborted: the table was removed or replaced.
    }
    if (inFlight.current !== controller) return;
    inFlight.current = null;
    // The user changed the mapping while waiting: the answer is about columns that may no longer look the same.
    if (latestMapping.current !== sentMapping) {
      setPhase({ kind: "error", message: "The mapping changed while AI was answering. Ask again to get fresh suggestions." });
      return;
    }
    setPhase(
      outcome.ok
        ? { kind: "result", asked: request.columns, suggestions: outcome.suggestions, dismissed: new Set() }
        : { kind: "error", message: outcome.message },
    );
  };

  const box = "mb-3 rounded-md border border-violet-200 bg-violet-50 px-3 py-2 text-xs text-slate-700";

  if (phase.kind === "idle") {
    return (
      <div className={box}>
        <p>
          {eligible.length} column{eligible.length === 1 ? "" : "s"} could use a second opinion.{" "}
          <button
            type="button"
            onClick={() => setPhase({ kind: "preview", chosen: new Set(eligible.map((entry) => entry.columnIndex)) })}
            className="ml-1 rounded-md border border-violet-300 bg-white px-2 py-0.5 font-medium text-violet-800 hover:bg-violet-100"
          >
            Ask AI
          </button>
        </p>
      </div>
    );
  }

  if (phase.kind === "preview") {
    const shown = buildSuggestRequest(mapping, new Set(eligible.map((entry) => entry.columnIndex)));
    const toggle = (column: number, checked: boolean) => {
      const chosen = new Set(phase.chosen);
      if (checked) chosen.add(column);
      else chosen.delete(column);
      setPhase({ kind: "preview", chosen });
    };
    return (
      <div className={box} role="group" aria-label="Values to send to AI">
        <p className="mb-2">
          Only the text below leaves your browser. It goes to OpenAI to suggest a field for each column.
          Serial, hostname, asset tag and assigned-to columns are never sent. Untick anything you would rather keep.
        </p>
        <ul className="mb-2 flex flex-col gap-1">
          {shown.columns.map((column) => (
            <li key={column.columnIndex}>
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  checked={phase.chosen.has(column.columnIndex)}
                  onChange={(event) => toggle(column.columnIndex, event.target.checked)}
                  aria-label={`Send column ${columnName(column)}`}
                  className="mt-0.5"
                />
                <span>
                  <span className="font-medium">{columnName(column)}</span>: {column.samples.join(" · ")}
                </span>
              </label>
            </li>
          ))}
        </ul>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={phase.chosen.size === 0}
            onClick={() => void send(phase.chosen)}
            className="rounded-md bg-violet-700 px-2.5 py-1 font-medium text-white hover:bg-violet-800 disabled:opacity-50"
          >
            Send to AI
          </button>
          <button
            type="button"
            onClick={() => setPhase({ kind: "idle" })}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1 hover:bg-slate-100"
          >
            Cancel
          </button>
        </div>
      </div>
    );
  }

  if (phase.kind === "sending") {
    return (
      <div className={box} role="status">
        Asking AI…
      </div>
    );
  }

  if (phase.kind === "error") {
    return (
      <div className={box} role="alert">
        {phase.message}{" "}
        <button type="button" onClick={() => setPhase({ kind: "idle" })} className="ml-1 underline">
          OK
        </button>
      </div>
    );
  }

  const open = usefulSuggestions(phase.suggestions, mapping).filter((suggestion) => !phase.dismissed.has(suggestion.columnIndex));
  const dismiss = (column: number) => setPhase({ ...phase, dismissed: new Set([...phase.dismissed, column]) });
  return (
    <div className={box} role="region" aria-label="AI suggestions">
      {open.length === 0 ? (
        <p>
          AI has no {phase.suggestions.length > 0 ? "further " : ""}suggestions for these columns.{" "}
          <button type="button" onClick={() => setPhase({ kind: "idle" })} className="ml-1 underline">
            OK
          </button>
        </p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {open.map((suggestion) => {
            const entry = mapping.find((candidate) => candidate.columnIndex === suggestion.columnIndex);
            const name = entry ? columnName(entry) : columnLetter(suggestion.columnIndex);
            return (
              <li key={suggestion.columnIndex} className="flex flex-wrap items-center gap-2">
                <span className="rounded bg-violet-200 px-1.5 py-0.5 text-[10px] font-semibold text-violet-900">AI</span>
                <span>
                  Column <span className="font-medium">{name}</span> → <span className="font-medium">{roleLabel(suggestion.role)}</span>
                  {suggestion.reason && <span className="text-slate-500"> — {suggestion.reason}</span>}
                </span>
                <button
                  type="button"
                  aria-label={`Accept ${roleLabel(suggestion.role)} for column ${name}`}
                  onClick={() => onAccept(suggestion.columnIndex, suggestion.role)}
                  className="rounded-md bg-violet-700 px-2 py-0.5 font-medium text-white hover:bg-violet-800"
                >
                  Accept
                </button>
                <button
                  type="button"
                  aria-label={`Reject suggestion for column ${name}`}
                  onClick={() => dismiss(suggestion.columnIndex)}
                  className="rounded-md border border-slate-300 bg-white px-2 py-0.5 hover:bg-slate-100"
                >
                  Reject
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
