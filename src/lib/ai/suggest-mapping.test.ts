import { describe, expect, it } from "vitest";
import type { ColumnMapping } from "../extract/types";
import { parseSuggestRequest, parseSuggestions } from "./contract";
import { buildSuggestRequest, eligibleColumns, isAiAssistOn, requestBytes, stillDescribes, usefulSuggestions } from "./suggest-mapping";

function column(columnIndex: number, overrides: Partial<ColumnMapping> = {}): ColumnMapping {
  return { columnIndex, header: `H${columnIndex}`, role: "ignore", confidence: 0, reason: "", samples: ["x"], ...overrides };
}

const ALL = (mapping: ColumnMapping[]) => new Set(mapping.map((entry) => entry.columnIndex));

describe("AI flag", () => {
  it("is on only for the exact value 'on'", () => {
    expect([undefined, "", "true", "ON", "1"].map(isAiAssistOn)).toEqual([false, false, false, false, false]);
    expect(isAiAssistOn("on")).toBe(true);
  });
});

describe("eligibleColumns", () => {
  it("never offers columns that may hold serials, names, hostnames or asset tags", () => {
    const mapping = [
      column(0, { role: "serial", confidence: 0.3 }),
      column(1, { role: "assignedTo", confidence: 0.3 }),
      column(2, { role: "hostname", confidence: 0.3 }),
      column(3, { role: "assetTag", confidence: 0.3 }),
      column(4, { unread: { kind: "role-taken", role: "serial" } }),
      column(5, { unread: { kind: "role-taken", role: "assignedTo" } }),
    ];
    expect(eligibleColumns(mapping)).toEqual([]);
  });

  it("offers unmapped, unread and low-confidence columns but not confident or empty ones", () => {
    const mapping = [
      column(0),
      column(1, { unread: { kind: "bare-number" } }),
      column(2, { unread: { kind: "role-taken", role: "model" } }),
      column(3, { role: "ram", confidence: 0.59 }),
      column(4, { role: "ram", confidence: 0.6 }),
      column(5, { samples: [] }),
    ];
    expect(eligibleColumns(mapping).map((entry) => entry.columnIndex)).toEqual([0, 1, 2, 3]);
  });

  it("respects a column the user set by hand, including one they chose to ignore", () => {
    const mapping = [column(0, { role: "ignore", confidence: 1, reason: "set by you" }), column(1, { role: "notes", confidence: 1 })];
    expect(eligibleColumns(mapping)).toEqual([]);
  });
});

describe("buildSuggestRequest", () => {
  it("sends only the chosen columns, cut to 5 samples of 80 characters, and lists the fields already taken", () => {
    const long = "y".repeat(200);
    const mapping = [
      column(0, { header: long, samples: [long, "2", "3", "4", "5", "6", "7", "8", "9"] }),
      column(1),
      column(2, { role: "model", confidence: 0.9 }),
      column(3, { role: "serial", confidence: 1 }),
    ];
    const request = buildSuggestRequest(mapping, new Set([0]));
    expect(request.columns).toHaveLength(1);
    expect(request.columns[0].header).toHaveLength(80);
    expect(request.columns[0].samples).toEqual(["y".repeat(80), "2", "3", "4", "5"]);
    expect(request.takenRoles).toEqual(["model", "serial"]);
    expect(parseSuggestRequest(request)).toEqual(request);
  });

  it("cannot be talked into sending a protected column by choosing it", () => {
    const mapping = [column(0, { role: "serial", confidence: 0.2 }), column(1)];
    expect(buildSuggestRequest(mapping, ALL(mapping)).columns.map((entry) => entry.columnIndex)).toEqual([1]);
  });
});

describe("requestBytes", () => {
  it("counts bytes, not characters, so non-Latin text is measured as the server measures it", () => {
    const latin = { columns: [{ columnIndex: 0, header: "a", samples: [] }], takenRoles: [] };
    const japanese = { columns: [{ columnIndex: 0, header: "機", samples: [] }], takenRoles: [] };
    expect(requestBytes(japanese) - requestBytes(latin)).toBe(2);
  });
});

describe("stillDescribes", () => {
  const mapping = [column(0, { header: "OS", samples: ["Windows 11", "macOS"] })];
  const asked = buildSuggestRequest(mapping, new Set([0])).columns;

  it("holds after the column's field changes, because the values are the same", () => {
    expect(stillDescribes(asked, [{ ...mapping[0], role: "notes", confidence: 1 }])).toBe(true);
  });

  it("fails once the values differ, as after re-uploading another file of the same name", () => {
    expect(stillDescribes(asked, [{ ...mapping[0], samples: ["yes", "no"] }])).toBe(false);
    expect(stillDescribes(asked, [{ ...mapping[0], header: "System" }])).toBe(false);
    expect(stillDescribes(asked, [])).toBe(false);
  });
});

describe("parseSuggestRequest", () => {
  const valid = { columns: [{ columnIndex: 0, header: "Mã", samples: ["a"] }], takenRoles: ["model"] };

  it("accepts a well-formed request", () => {
    expect(parseSuggestRequest(valid)).toEqual(valid);
  });

  it.each([
    ["no columns", { ...valid, columns: [] }],
    ["31 columns", { ...valid, columns: Array.from({ length: 31 }, (_, i) => ({ columnIndex: i, header: "", samples: [] })) }],
    ["6 samples", { ...valid, columns: [{ columnIndex: 0, header: "", samples: ["1", "2", "3", "4", "5", "6"] }] }],
    ["an 81-character cell", { ...valid, columns: [{ columnIndex: 0, header: "", samples: ["z".repeat(81)] }] }],
    ["a duplicate column", { ...valid, columns: [valid.columns[0], valid.columns[0]] }],
    ["an unknown taken field", { ...valid, takenRoles: ["password"] }],
    ["a negative column", { ...valid, columns: [{ columnIndex: -1, header: "", samples: [] }] }],
    ["a string", "hello"],
  ])("rejects %s", (_label, value) => {
    expect(parseSuggestRequest(value)).toBeNull();
  });
});

describe("parseSuggestions", () => {
  it("keeps known fields for asked columns and drops everything else", () => {
    const reply = {
      suggestions: [
        { columnIndex: 0, role: "model", reason: "names like Latitude" },
        { columnIndex: 1, role: "password", reason: "" },
        { columnIndex: 9, role: "ram", reason: "not asked" },
        { columnIndex: 0, role: "cpu", reason: "duplicate" },
        "junk",
      ],
    };
    expect(parseSuggestions(reply, new Set([0, 1]))).toEqual([{ columnIndex: 0, role: "model", reason: "names like Latitude" }]);
  });

  it("returns null for a reply of the wrong shape", () => {
    expect(parseSuggestions({ answer: [] }, new Set([0]))).toBeNull();
    expect(parseSuggestions(null, new Set([0]))).toBeNull();
  });
});

describe("usefulSuggestions", () => {
  it("hides 'ignore' and suggestions that match what the column already uses", () => {
    const mapping = [column(0, { role: "ram", confidence: 0.4 }), column(1), column(2)];
    const suggestions = [
      { columnIndex: 0, role: "ram" as const, reason: "" },
      { columnIndex: 1, role: "ignore" as const, reason: "" },
      { columnIndex: 2, role: "cpu" as const, reason: "" },
    ];
    expect(usefulSuggestions(suggestions, mapping).map((entry) => entry.columnIndex)).toEqual([2]);
  });
});
