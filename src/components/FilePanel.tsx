"use client";

import { useState } from "react";
import { AI_ASSIST_ENABLED } from "@/lib/ai/suggest-mapping";
import { countUnread } from "@/lib/extract/map-columns";
import { LOW_CONFIDENCE } from "@/lib/extract/quality";
import type { FileResult } from "@/lib/extract/process-file";
import type { ColumnRole, TableResult } from "@/lib/extract/types";
import { AiSuggest } from "./AiSuggest";
import { MappingEditor } from "./MappingEditor";

interface FilePanelProps {
  file: FileResult;
  onRemap: (fileName: string, tableKey: string, column: number, role: ColumnRole) => void;
  onRemove: (fileName: string) => void;
}

function headerDescription(table: TableResult, rowOffset: number): string {
  const { headerRow } = table.location;
  return headerRow === null ? "no header row (columns guessed from their values)" : `header on row ${rowOffset + headerRow + 1}`;
}

export function FilePanel({ file, onRemap, onRemove }: FilePanelProps) {
  // What the user chose per table (shown or hidden). Without a choice, a table opens only when nothing was read.
  const [openChoice, setOpenChoice] = useState<Record<string, boolean>>({});
  const choose = (key: string, open: boolean) => setOpenChoice((current) => ({ ...current, [key]: open }));
  const remap = (tableKey: string, column: number, role: ColumnRole) => {
    // Keep the editor open while the user is fixing the table, even once assets appear.
    choose(tableKey, true);
    onRemap(file.fileName, tableKey, column, role);
  };

  return (
    <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-4">
        <h2 className="font-medium break-all">{file.fileName}</h2>
        <button
          type="button"
          onClick={() => onRemove(file.fileName)}
          className="shrink-0 text-xs text-slate-500 hover:text-slate-900"
        >
          Remove
        </button>
      </div>

      {file.status === "error" ? (
        <p role="alert" className="mt-2 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">
          {file.message}
        </p>
      ) : (
        <div className="mt-2 flex flex-col gap-2 text-sm">
          {file.tables.length === 0 && file.issues.length === 0 && (
            <p className="text-slate-600">No assets found.</p>
          )}
          {file.issues.map((issue) => (
            <p key={`${issue.sheetName}-${issue.kind}`} className="rounded-md bg-amber-50 px-3 py-2 text-amber-900">
              <span className="font-medium">
                Sheet “{issue.sheetName}”{issue.kind === "truncated" ? ":" : " skipped:"}
              </span>{" "}
              {issue.message}
            </p>
          ))}
          {file.tables.map((table) => {
            const sheet = file.sheets.find((candidate) => candidate.name === table.sheetName);
            const unmapped = table.mapping.filter((entry) => entry.role === "ignore" && entry.header && !entry.unread).length;
            const unread = countUnread(table.mapping);
            const weak = table.mapping.filter((entry) => entry.role !== "ignore" && entry.confidence < LOW_CONFIDENCE).length;
            const isEmpty = table.assets.length === 0;
            // A table we could not read opens its mapping straight away: that is the way to fix it.
            const isOpen = openChoice[table.key] ?? isEmpty;
            return (
              <div key={table.key} className="rounded-lg border border-slate-200">
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                  <p>
                    <span className="font-medium">Sheet “{table.sheetName}”</span>
                    {sheet?.hidden && (
                      <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-900">hidden sheet</span>
                    )}
                    {isEmpty && (
                      <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-900">
                        no assets recognised — map the columns below
                      </span>
                    )}
                    {table.tableIndex > 0 && <span> · table {table.tableIndex + 1}</span>}
                    <span className="text-slate-600">
                      {" "}
                      · {headerDescription(table, sheet?.rowOffset ?? 0)} · {table.assets.length} assets
                      {table.skippedRows.length > 0 &&
                        ` · ${table.skippedRows.length} row${table.skippedRows.length === 1 ? "" : "s"} skipped`}
                    </span>
                    {(weak > 0 || unmapped > 0) && (
                      <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-900">
                        {[weak > 0 && `${weak} uncertain`, unmapped > 0 && `${unmapped} unused`].filter(Boolean).join(", ")}{" "}
                        column{weak + unmapped === 1 ? "" : "s"}
                      </span>
                    )}
                    {unread > 0 && (
                      <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-900">
                        {unread} column{unread === 1 ? "" : "s"} not read — check the mapping
                      </span>
                    )}
                  </p>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => choose(table.key, !isOpen)}
                    className="rounded-md border border-slate-300 px-2.5 py-1 text-xs hover:bg-slate-100"
                  >
                    {isOpen ? "Hide column mapping" : "Check column mapping"}
                  </button>
                </div>
                {sheet?.hidden && (
                  <p className="mx-3 mb-2 rounded-md bg-amber-50 px-3 py-2 text-amber-900">
                    This sheet is hidden in the workbook. Its rows are included; check they are still current.
                  </p>
                )}
                {isOpen && (
                  <div className="border-t border-slate-200 px-3 py-3">
                    {AI_ASSIST_ENABLED && (
                      <AiSuggest mapping={table.mapping} onAccept={(column, role) => remap(table.key, column, role)} />
                    )}
                    <MappingEditor mapping={table.mapping} onChange={(column, role) => remap(table.key, column, role)} />
                    {table.skippedRows.length > 0 && (
                      <details className="mt-3 text-xs text-slate-600">
                        <summary className="cursor-pointer">Skipped rows</summary>
                        <ul className="mt-1 list-disc pl-5">
                          {table.skippedRows.map((row) => (
                            <li key={row.rowNumber}>
                              Row {row.rowNumber}: {row.reason}
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </article>
  );
}
