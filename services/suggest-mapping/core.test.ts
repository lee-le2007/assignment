import { describe, expect, it, vi } from "vitest";
import type { SuggestRequest } from "../../src/lib/ai/contract";
import { createHandler, type Dependencies, type HttpEvent } from "./core";

const SECRET_HEADER = "Tên nhân viên";
const SECRET_CELL = "Nguyen Van A";
const REQUEST: SuggestRequest = { columns: [{ columnIndex: 2, header: SECRET_HEADER, samples: [SECRET_CELL] }], takenRoles: ["serial"] };

function post(body: unknown, method = "POST"): HttpEvent {
  return { body: typeof body === "string" ? body : JSON.stringify(body), requestContext: { http: { method } } };
}

function setup(overrides: Partial<Dependencies> = {}) {
  const logged: string[] = [];
  const deps: Dependencies = {
    claimDailySlot: vi.fn(async () => "ok" as const),
    suggest: vi.fn(async () => ({ suggestions: [{ columnIndex: 2, role: "notes" as const, reason: "free text" }], inputTokens: 900, outputTokens: 120 })),
    log: (entry) => logged.push(JSON.stringify(entry)),
    now: () => 1_000,
    ...overrides,
  };
  return { handler: createHandler(deps), deps, logged };
}

describe("suggest-mapping handler", () => {
  it("returns the model's suggestions for a valid request", async () => {
    const { handler, deps } = setup();
    const result = await handler(post(REQUEST));
    expect(result.statusCode).toBe(200);
    expect(JSON.parse(result.body)).toEqual({ suggestions: [{ columnIndex: 2, role: "notes", reason: "free text" }] });
    expect(deps.suggest).toHaveBeenCalledWith(REQUEST);
    expect(result.headers["cache-control"]).toBe("no-store");
  });

  it("decodes a base64 body", async () => {
    const { handler } = setup();
    const event = { ...post(REQUEST), body: Buffer.from(JSON.stringify(REQUEST)).toString("base64"), isBase64Encoded: true };
    expect((await handler(event)).statusCode).toBe(200);
  });

  it.each([
    ["a GET", post(REQUEST, "GET"), 405],
    ["a body over 16 KB", post("x".repeat(16 * 1024 + 1)), 400],
    ["invalid JSON", post("{not json"), 400],
    ["the wrong shape", post({ columns: "all" }), 400],
  ])("refuses %s without counting or calling the model", async (_label, event, status) => {
    const { handler, deps } = setup();
    expect((await handler(event)).statusCode).toBe(status);
    expect(deps.claimDailySlot).not.toHaveBeenCalled();
    expect(deps.suggest).not.toHaveBeenCalled();
  });

  it("answers 429 once the daily cap is spent, without calling the model", async () => {
    const { handler, deps } = setup({ claimDailySlot: vi.fn(async () => "exhausted" as const) });
    expect((await handler(post(REQUEST))).statusCode).toBe(429);
    expect(deps.suggest).not.toHaveBeenCalled();
  });

  it("answers 503 when the counter cannot be read, without calling the model", async () => {
    const { handler, deps } = setup({ claimDailySlot: vi.fn(async () => Promise.reject(new Error("throttled"))) });
    expect((await handler(post(REQUEST))).statusCode).toBe(503);
    expect(deps.suggest).not.toHaveBeenCalled();
  });

  it("answers 502 when the model fails", async () => {
    const { handler } = setup({ suggest: vi.fn(async () => Promise.reject(new Error(`bad: ${SECRET_CELL}`))) });
    const result = await handler(post(REQUEST));
    expect(result.statusCode).toBe(502);
    expect(result.body).not.toContain(SECRET_CELL);
  });

  it("logs the error's name and stop reason, which say why the model failed", async () => {
    class ModelReplyError extends Error {
      constructor(readonly reason: string) {
        super(`reply not usable for ${SECRET_CELL}`);
        this.name = "ModelReplyError";
      }
    }
    const { handler, logged } = setup({ suggest: vi.fn(async () => Promise.reject(new ModelReplyError("max_tokens"))) });
    await handler(post(REQUEST));
    expect(JSON.parse(logged[0])).toMatchObject({ outcome: "error", errorKind: "ModelReplyError", reason: "max_tokens", status: 502 });
  });

  it("does not log a 'reason' that could be free text", async () => {
    const error = Object.assign(new Error("x"), { reason: `${SECRET_CELL} said hello` });
    const { handler, logged } = setup({ suggest: vi.fn(async () => Promise.reject(error)) });
    await handler(post(REQUEST));
    expect(logged[0]).not.toContain(SECRET_CELL);
  });

  it("never logs header or cell text, whatever the outcome", async () => {
    const outcomes: Array<Partial<Dependencies>> = [
      {},
      { claimDailySlot: vi.fn(async () => "exhausted" as const) },
      { claimDailySlot: vi.fn(async () => Promise.reject(new Error(SECRET_CELL))) },
      { suggest: vi.fn(async () => Promise.reject(new Error(`model echoed ${SECRET_HEADER} ${SECRET_CELL}`))) },
    ];
    for (const overrides of outcomes) {
      const { handler, logged } = setup(overrides);
      await handler(post(REQUEST));
      expect(logged).toHaveLength(1);
      expect(logged[0]).not.toContain(SECRET_CELL);
      expect(logged[0]).not.toContain(SECRET_HEADER);
    }
  });
});
