"use client";

import { useRef, useState } from "react";
import { AI_ASSIST_ENABLED } from "@/lib/ai/suggest-mapping";
import { ACCEPTED_EXTENSIONS } from "@/lib/extract/read-workbook";

const SAMPLES = ["sample_assets_1.xlsx", "sample_assets_2.csv", "unseen_layout.csv"];

interface UploadZoneProps {
  onFiles: (files: File[]) => void;
  onSample: (name: string) => void;
  pending: string[];
}

export function UploadZone({ onFiles, onSample, pending }: UploadZoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  return (
    <section className="flex flex-col gap-3">
      <div
        role="button"
        tabIndex={0}
        aria-label="Upload spreadsheets"
        onClick={() => inputRef.current?.click()}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          onFiles(Array.from(event.dataTransfer.files));
        }}
        className={`flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${
          dragging ? "border-sky-500 bg-sky-50" : "border-slate-300 bg-white hover:border-slate-400"
        }`}
      >
        <p className="font-medium">Drop spreadsheets here, or click to choose</p>
        <p className="text-xs text-slate-500">
          {ACCEPTED_EXTENSIONS.join(" · ")} — several files at once is fine.{" "}
          {AI_ASSIST_ENABLED
            ? "Nothing is uploaded unless you choose Ask AI, which first shows the few values it would send."
            : "Nothing is uploaded to a server."}
        </p>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={ACCEPTED_EXTENSIONS.join(",")}
          className="hidden"
          onChange={(event) => {
            onFiles(Array.from(event.target.files ?? []));
            event.target.value = "";
          }}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-slate-500">Or try a sample:</span>
        {SAMPLES.map((name) => (
          <button
            key={name}
            type="button"
            onClick={() => onSample(name)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1 hover:bg-slate-100"
          >
            {name}
          </button>
        ))}
        {pending.length > 0 && (
          <span role="status" className="text-slate-500">
            Reading {pending.join(", ")}…
          </span>
        )}
      </div>
    </section>
  );
}
