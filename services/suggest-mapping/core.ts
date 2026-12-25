import { parseSuggestRequest, SUGGEST_LIMITS, type SuggestRequest, type Suggestion } from "../../src/lib/ai/contract";

/** The HTTP part of the Lambda, with its I/O injected so it can be tested without AWS. */

export interface HttpEvent {
  body?: string;
  isBase64Encoded?: boolean;
  requestContext?: { http?: { method?: string } };
}

export interface HttpResult {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

export interface ModelAnswer {
  suggestions: Suggestion[];
  inputTokens: number;
  outputTokens: number;
}

export interface Dependencies {
  /** "ok" when today's budget had room and one call was counted; throws when the counter cannot be read. */
  claimDailySlot: () => Promise<"ok" | "exhausted">;
  suggest: (request: SuggestRequest) => Promise<ModelAnswer>;
  /** One JSON line per request. Receives counts and outcomes only, never header or cell text. */
  log: (entry: Record<string, string | number>) => void;
  now: () => number;
}

function reply(statusCode: number, body: unknown): HttpResult {
  return {
    statusCode,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
    body: JSON.stringify(body),
  };
}

function readBody(event: HttpEvent): string {
  const raw = event.body ?? "";
  return event.isBase64Encoded ? Buffer.from(raw, "base64").toString("utf8") : raw;
}

export function createHandler(deps: Dependencies) {
  return async (event: HttpEvent): Promise<HttpResult> => {
    const started = deps.now();
    const finish = (statusCode: number, body: unknown, outcome: string, extra: Record<string, number> = {}) => {
      deps.log({ event: "suggest-mapping", outcome, status: statusCode, ms: deps.now() - started, ...extra });
      return reply(statusCode, body);
    };

    if (event.requestContext?.http?.method !== "POST") return finish(405, { error: "POST only" }, "method");

    const text = readBody(event);
    if (Buffer.byteLength(text, "utf8") > SUGGEST_LIMITS.bodyBytes) return finish(400, { error: "Request too large" }, "too-large");
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      return finish(400, { error: "Body is not JSON" }, "not-json");
    }
    const request = parseSuggestRequest(json);
    if (!request) return finish(400, { error: "Body does not match the expected shape" }, "invalid");

    let slot: "ok" | "exhausted";
    try {
      slot = await deps.claimDailySlot();
    } catch (error) {
      // An unreadable counter is not an empty one: refuse rather than spend without a limit.
      return logError(deps, error, 503, started);
    }
    if (slot === "exhausted") return finish(429, { error: "Daily limit reached" }, "daily-cap");

    try {
      const answer = await deps.suggest(request);
      return finish(200, { suggestions: answer.suggestions }, "ok", {
        columns: request.columns.length,
        suggestions: answer.suggestions.length,
        inputTokens: answer.inputTokens,
        outputTokens: answer.outputTokens,
      });
    } catch (error) {
      return logError(deps, error, 502, started);
    }
  };
}

/** A numeric or short fixed-vocabulary field of an error, never its message: SDK messages can quote the request. */
function field(error: unknown, key: "status" | "reason"): number | string | undefined {
  if (typeof error !== "object" || error === null || !(key in error)) return undefined;
  const value: unknown = Reflect.get(error, key);
  if (typeof value === "number") return value;
  return typeof value === "string" && /^[a-z_]{1,40}$/.test(value) ? value : undefined;
}

/** Logs the error's class, upstream status and stop reason only. */
function logError(deps: Dependencies, error: unknown, statusCode: number, started: number): HttpResult {
  const kind = error instanceof Error ? error.name : typeof error;
  deps.log({
    event: "suggest-mapping",
    outcome: "error",
    errorKind: kind,
    upstreamStatus: field(error, "status") ?? 0,
    reason: field(error, "reason") ?? "",
    status: statusCode,
    ms: deps.now() - started,
  });
  return reply(statusCode, { error: statusCode === 503 ? "Service unavailable" : "AI could not answer" });
}
