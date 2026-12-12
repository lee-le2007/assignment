"use client";

import { useMemo, useState, type ReactNode } from "react";
import { formatCapacity } from "@/lib/extract/normalise";
import { toCsv, toJson } from "@/lib/extract/export";
import type { Asset, FieldValue } from "@/lib/extract/types";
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
  const visible = useMemo(() => {
    const test = FILTERS.find((candidate) => candidate.id === filter)?.test ?? (() => true);
    return assets.filter(test);
  }, [assets, filter]);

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
              {label} <span className="tabular-nums text-slate-500">{assets.filter(test).length}</span>
            </button>
          ))}
        </div>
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

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500">
            <tr>
              {["Type", "Manufacturer", "Model", "Serial", "CPU", "RAM", "Storage", "Screen", "Source", "Notes"].map(
                (heading) => (
                  <th key={heading} className="px-3 py-2 font-medium whitespace-nowrap">
                    {heading}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {visible.map((asset) => (
              <tr key={asset.id} className="border-t border-slate-100 align-top">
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
            ))}
            {visible.length === 0 && (
              <tr>
                <td colSpan={10} className="px-3 py-6 text-center text-slate-500">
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
