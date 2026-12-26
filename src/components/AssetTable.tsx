"use client";

import { useMemo, useRef, useState, type ReactNode } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { formatCapacity } from "@/lib/extract/normalise";
import { extraFieldsInUse, toCsv, toJson } from "@/lib/extract/export";
import { roleLabel } from "@/lib/extract/field-dictionary";
import type { Asset, ExtraField, FieldValue } from "@/lib/extract/types";
import { confidenceTone } from "./ConfidenceBadge";

type Filter = "all" | "computers" | "not-computers" | "review";

const FILTERS: Array<{ id: Filter; label: string; test: (asset: Asset) => boolean }> = [
  { id: "all", label: "All", test: () => true },
  { id: "computers", label: "Computers", test: (asset) => asset.isComputer === true },
  { id: "not-computers", label: "Not computers", test: (asset) => asset.isComputer === false },
  {
    id: "review",
    label: "Needs review",
    test: (asset) => asset.warnings.some((warning) => warning.code !== "not-a-computer"),
  },
];

/** Above this many rows only the rows in view are rendered; smaller tables stay whole so the browser's find works. */
const VIRTUALIZE_ABOVE = 200;
const ESTIMATED_ROW_HEIGHT = 41;

/** The text a reviewer can see in a row, lower-cased, for the search box. */
function searchText(asset: Asset): string {
  return [asset.assetType, asset.manufacturer, asset.model, asset.serial, asset.cpu]
    .map((field) => (field ? String(field.value) : ""))
    .concat(asset.sheetName)
    .join(" ")
    .toLowerCase();
}

const SOURCE_LABEL = { column: "its own column", parsed: "parsed from text", inferred: "inferred from the model" } as const;

const TONE_CELL = {
  low: "bg-amber-50 text-amber-900 underline decoration-amber-400 decoration-dotted",
  medium: "",
  high: "",
} as const;

function Value<T>({ field, render }: { field: FieldValue<T> | null; render: (value: T) => ReactNode }) {
  if (!field) return <span className="text-slate-300">—</span>;
  const tone = confidenceTone(field.confidence);
  return (
    <span
      title={`From “${field.raw}” (${SOURCE_LABEL[field.source]}), confidence ${Math.round(field.confidence * 100)}%`}
      className={`rounded px-1 ${TONE_CELL[tone]}`}
    >
      {render(field.value)}
    </span>
  );
}

/** The warnings column is already called "Notes", so a notes column from the file gets its own name. */
function extraHeading(field: ExtraField): string {
  return field === "notes" ? "Notes (from file)" : roleLabel(field);
}

function download(content: string, fileName: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

export function AssetTable({ assets }: { assets: Asset[] }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const matching = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return needle ? assets.filter((asset) => searchText(asset).includes(needle)) : assets;
  }, [assets, query]);
  const visible = useMemo(() => {
    const test = FILTERS.find((candidate) => candidate.id === filter)?.test ?? (() => true);
    return matching.filter(test);
  }, [matching, filter]);

  // From all assets, not only the filtered ones, so columns don't come and go while filtering or searching.
  const extraFields = useMemo(() => extraFieldsInUse(assets), [assets]);
  const columnCount = 10 + extraFields.length;

  const isVirtual = visible.length > VIRTUALIZE_ABOVE;
  const scrollRef = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line react-hooks/incompatible-library -- the React Compiler is not enabled in this app
  const virtualizer = useVirtualizer({
    count: visible.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ESTIMATED_ROW_HEIGHT,
    overscan: 10,
    enabled: isVirtual,
  });
  const virtualRows = virtualizer.getVirtualItems();
  const rowsToRender = isVirtual ? virtualRows.map((row) => row.index) : visible.map((_, index) => index);
  const padTop = isVirtual ? (virtualRows[0]?.start ?? 0) : 0;
  const padBottom = isVirtual ? virtualizer.getTotalSize() - (virtualRows.at(-1)?.end ?? 0) : 0;

  return (
    <section className="flex flex-col gap-3" aria-label="Extracted assets">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="tablist" className="flex gap-1 rounded-lg bg-slate-200 p-1 text-sm">
          {FILTERS.map(({ id, label, test }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={filter === id}
              onClick={() => setFilter(id)}
              className={`rounded-md px-3 py-1 ${filter === id ? "bg-white shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
            >
              {label} <span className="tabular-nums text-slate-500">{matching.filter(test).length}</span>
            </button>
          ))}
        </div>
        <input
          type="search"
          aria-label="Search assets"
          placeholder="Search model, serial, CPU…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="w-56 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm"
        />
        <div className="flex items-center gap-2 text-sm">
          <span className="text-xs text-slate-500">
            <span className="rounded bg-amber-50 px-1 text-amber-900 underline decoration-amber-400 decoration-dotted">
              highlighted
            </span>{" "}
            = double-check · hover any value to see where it came from
          </span>
          <button
            type="button"
            onClick={() => download(toCsv(assets), "assets.csv", "text/csv")}
            className="rounded-md bg-slate-900 px-3 py-1.5 text-white hover:bg-slate-700"
          >
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => download(toJson(assets), "assets.json", "application/json")}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 hover:bg-slate-100"
          >
            Export JSON
          </button>
        </div>
      </div>

      <div
        ref={scrollRef}
        role="region"
        aria-label="Asset rows"
        tabIndex={0}
        className={`overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm ${isVirtual ? "max-h-[70vh] overflow-y-auto" : ""}`}
      >
        <table className="w-full text-left text-sm">
          <thead className="sticky top-0 z-10 bg-slate-50 text-xs text-slate-500">
            <tr>
              {[
                "Type", "Manufacturer", "Model", "Serial", "CPU", "RAM", "Storage", "Screen",
                ...extraFields.map(extraHeading), "Source", "Notes",
              ].map(
                (heading) => (
                  <th key={heading} className="px-3 py-2 font-medium whitespace-nowrap">
                    {heading}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {padTop > 0 && (
              <tr aria-hidden="true">
                <td colSpan={columnCount} style={{ height: padTop, padding: 0 }} />
              </tr>
            )}
            {rowsToRender.map((index) => {
              const asset = visible[index];
              return (
                <tr
                  key={asset.id}
                  data-index={index}
                  ref={isVirtual ? virtualizer.measureElement : undefined}
                  className="border-t border-slate-100 align-top"
                >
                  <td className="px-3 py-2 capitalize">
                    <Value field={asset.assetType} render={(value) => value} />
                  </td>
                  <td className="px-3 py-2">
                    <Value field={asset.manufacturer} render={(value) => value} />
                  </td>
                  <td className="px-3 py-2">
                    <Value field={asset.model} render={(value) => value} />
                  </td>
                  <td className="px-3 py-2 font-mono text-xs">
                    <Value field={asset.serial} render={(value) => value} />
                  </td>
                  <td className="px-3 py-2">
                    <Value field={asset.cpu} render={(value) => value} />
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap tabular-nums">
                    <Value field={asset.ramGb} render={(value) => `${value} GB`} />
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <Value
                      field={asset.storage}
                      render={(value) => (value.text.includes("×") ? `${value.text} (${formatCapacity(value.totalGb)})` : value.text)}
                    />
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap tabular-nums">
                    <Value field={asset.screenInches} render={(value) => `${value}″`} />
                  </td>
                  {extraFields.map((field) => (
                    <td key={field} className="px-3 py-2">
                      {asset.extras[field] ?? <span className="text-slate-300">—</span>}
                    </td>
                  ))}
                  <td className="px-3 py-2 text-xs whitespace-nowrap text-slate-500">
                    {asset.sheetName} · row {asset.rowNumber}
                  </td>
                  <td className="px-3 py-2 text-xs">
                    <ul className="flex flex-col gap-0.5">
                      {asset.warnings.map((warning) => (
                        <li
                          key={warning.code}
                          className={warning.code === "not-a-computer" ? "text-slate-500" : "text-amber-800"}
                        >
                          {warning.message}
                        </li>
                      ))}
                    </ul>
                  </td>
                </tr>
              );
            })}
            {padBottom > 0 && (
              <tr aria-hidden="true">
                <td colSpan={columnCount} style={{ height: padBottom, padding: 0 }} />
              </tr>
            )}
            {visible.length === 0 && (
              <tr>
                <td colSpan={columnCount} className="px-3 py-6 text-center text-slate-500">
                  Nothing in this view.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
