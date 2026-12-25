import { parseSuggestions, SUGGEST_LIMITS, type SuggestRequest, type Suggestion } from "./contract";
import { requestBytes } from "./suggest-mapping";

/** The only place in the app that sends anything taken from a file, and only after the user confirmed it. */

export const SUGGEST_ENDPOINT = "/api/suggest-mapping";
const TIMEOUT_MS = 30_000;

export type SuggestOutcome = { ok: true; suggestions: Suggestion[] } | { ok: false; message: string };

const BY_HAND = "You can still map the columns by hand.";

function messageForStatus(status: number): string {
  if (status === 429) return `AI is busy or today's limit is reached. ${BY_HAND}`;
  if (status === 400) return `The AI service rejected the request. ${BY_HAND}`;
  return `AI could not answer this time. ${BY_HAND}`;
}

export async function requestSuggestions(request: SuggestRequest, signal: AbortSignal): Promise<SuggestOutcome> {
  if (requestBytes(request) > SUGGEST_LIMITS.bodyBytes) {
    return { ok: false, message: "That is too much text to send at once. Untick some columns and try again." };
  }
  let response: Response;
  try {
    response = await fetch(SUGGEST_ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(request),
      signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
    });
  } catch (error) {
    if (signal.aborted) throw error;
    const timedOut = error instanceof DOMException && error.name === "TimeoutError";
    return { ok: false, message: `${timedOut ? "AI took too long to answer." : "Could not reach the AI service."} ${BY_HAND}` };
  }
  if (!response.ok) return { ok: false, message: messageForStatus(response.status) };

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return { ok: false, message: `AI sent an answer the app could not read. ${BY_HAND}` };
  }
  const suggestions = parseSuggestions(body, new Set(request.columns.map((column) => column.columnIndex)));
  if (suggestions === null) return { ok: false, message: `AI sent an answer the app could not read. ${BY_HAND}` };
  return { ok: true, suggestions };
}
