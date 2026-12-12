import { describe, expect, it } from "vitest";
import { createUploadTracker } from "./upload-requests";

describe("upload request tracker", () => {
  it("lets only the latest upload of a file name write its result", () => {
    const tracker = createUploadTracker();
    const older = tracker.start("assets.csv");
    const newer = tracker.start("assets.csv");
    // The newer upload finishes first; the older one must not overwrite it afterwards.
    expect(tracker.finish(newer)).toBe(true);
    expect(tracker.finish(older)).toBe(false);
  });

  it("keeps a file pending until its latest upload settles", () => {
    const tracker = createUploadTracker();
    const older = tracker.start("assets.csv");
    const newer = tracker.start("assets.csv");
    expect(tracker.finish(older)).toBe(false);
    expect(tracker.isPending("assets.csv")).toBe(true);
    expect(tracker.finish(newer)).toBe(true);
    expect(tracker.isPending("assets.csv")).toBe(false);
  });

  it("drops a result that arrives after the file was removed", () => {
    const tracker = createUploadTracker();
    const upload = tracker.start("assets.csv");
    tracker.cancel("assets.csv");
    expect(tracker.isPending("assets.csv")).toBe(false);
    expect(tracker.finish(upload)).toBe(false);
  });

  it("tracks each file name on its own", () => {
    const tracker = createUploadTracker();
    const first = tracker.start("a.csv");
    const second = tracker.start("b.xlsx");
    tracker.cancel("a.csv");
    expect(tracker.finish(second)).toBe(true);
    expect(tracker.finish(first)).toBe(false);
  });
});
