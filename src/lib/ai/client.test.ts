import { afterEach, describe, expect, it, vi } from "vitest";
import { requestSuggestions } from "./client";

afterEach(() => vi.unstubAllGlobals());

describe("requestSuggestions", () => {
  it("refuses a request over the server's size limit without sending it", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const samples = Array.from({ length: 5 }, () => "機".repeat(80));
    const columns = Array.from({ length: 30 }, (_, columnIndex) => ({ columnIndex, header: "機".repeat(80), samples }));
    const outcome = await requestSuggestions({ columns, takenRoles: [] }, new AbortController().signal);
    expect(outcome).toEqual({ ok: false, message: expect.stringContaining("Untick some columns") });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("turns a 429 into a message and keeps only valid suggestions from a 200", async () => {
    const request = { columns: [{ columnIndex: 3, header: "OS", samples: ["Windows 11"] }], takenRoles: [] };
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 429 })));
    expect(await requestSuggestions(request, new AbortController().signal)).toEqual({ ok: false, message: expect.stringContaining("limit") });

    const body = { suggestions: [{ columnIndex: 3, role: "notes", reason: "" }, { columnIndex: 9, role: "ram", reason: "" }] };
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status: 200 })));
    expect(await requestSuggestions(request, new AbortController().signal)).toEqual({
      ok: true,
      suggestions: [{ columnIndex: 3, role: "notes", reason: "" }],
    });
  });
});
