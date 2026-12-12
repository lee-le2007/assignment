"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { processFile, remapTable, type FileResult } from "@/lib/extract/process-file";
import { annotateQuality } from "@/lib/extract/quality";
import type { ColumnRole } from "@/lib/extract/types";
import { createUploadTracker } from "@/lib/upload-requests";
import { AssetTable } from "./AssetTable";
import { FilePanel } from "./FilePanel";
import { SummaryCards } from "./SummaryCards";
import { UploadZone } from "./UploadZone";

export function AssetExtractor() {
  const [files, setFiles] = useState<FileResult[]>([]);
  const [pending, setPending] = useState<string[]>([]);
  const uploads = useRef(createUploadTracker());

  const addResult = useCallback((result: FileResult) => {
    // Re-uploading a file with the same name replaces the earlier result.
    setFiles((previous) => [...previous.filter((file) => file.fileName !== result.fileName), result]);
  }, []);

  const runForFile = useCallback(
    async (fileName: string, load: () => Promise<ArrayBuffer>) => {
      const token = uploads.current.start(fileName);
      setPending((previous) => (previous.includes(fileName) ? previous : [...previous, fileName]));
      let result: FileResult;
      try {
        result = processFile(fileName, await load());
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        result = { status: "error", fileName, message: `"${fileName}" could not be opened: ${detail}` };
      }
      // A newer upload of the same name, or a removal, has superseded this one.
      if (!uploads.current.finish(token)) return;
      addResult(result);
      setPending((previous) => previous.filter((name) => name !== fileName));
    },
    [addResult],
  );

  const handleFiles = useCallback(
    (selected: File[]) => Promise.all(selected.map((file) => runForFile(file.name, () => file.arrayBuffer()))),
    [runForFile],
  );

  const handleSample = useCallback(
    (name: string) =>
      runForFile(name, async () => {
        const response = await fetch(`/samples/${encodeURIComponent(name)}`);
        if (!response.ok) throw new Error(`download failed (HTTP ${response.status})`);
        return response.arrayBuffer();
      }),
    [runForFile],
  );

  const handleRemap = useCallback((fileName: string, tableKey: string, column: number, role: ColumnRole) => {
    setFiles((previous) =>
      previous.map((file) =>
        file.fileName === fileName && file.status === "ok" ? remapTable(file, tableKey, column, role) : file,
      ),
    );
  }, []);

  const removeFile = useCallback((fileName: string) => {
    uploads.current.cancel(fileName);
    setPending((previous) => previous.filter((name) => name !== fileName));
    setFiles((previous) => previous.filter((file) => file.fileName !== fileName));
  }, []);

  const assets = useMemo(
    () =>
      annotateQuality(
        files.flatMap((file) => (file.status === "ok" ? file.tables.flatMap((table) => table.assets) : [])),
      ),
    [files],
  );

  return (
    <div className="flex flex-col gap-6">
      <UploadZone onFiles={handleFiles} onSample={handleSample} pending={pending} />

      {files.length > 0 && (
        <section className="flex flex-col gap-3" aria-label="Uploaded files">
          {files.map((file) => (
            <FilePanel key={file.fileName} file={file} onRemap={handleRemap} onRemove={removeFile} />
          ))}
        </section>
      )}

      {assets.length > 0 && (
        <>
          <SummaryCards assets={assets} />
          <AssetTable assets={assets} />
        </>
      )}
    </div>
  );
}
