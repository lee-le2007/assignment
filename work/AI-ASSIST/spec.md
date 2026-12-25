# Spec: AI-ASSIST — suggest a field for columns the rules could not map (dev only)

**Status:** approved 2026-12-25 (D1 change, cap 200/day). Model changed the same day from Claude Opus 5.5 to OpenAI
gpt-oss-120b on Bedrock, then to the OpenAI API (`gpt-5.4-mini`) with a key in Secrets Manager: Bedrock turned out
to be disabled for the whole account. No ticket key yet: rename this folder once the ticket exists.
**Scope:** `assets-dev.nhutfessional.com` only. uat and prod keep today's behaviour.

## Summary
The rule pipeline stays the core and runs first, unchanged. For columns it left unread or is unsure about, the user can
press **Ask AI**, see exactly what will be sent, and accept or reject each suggestion. An accepted suggestion goes
through the existing remap path, the same as a manual fix.

Out of scope: parsing free-text cells with AI, editing single cells, saving mappings between visits.

## Options considered
| | Approach | Verdict |
|---|---|---|
| A | User pastes their own API key, browser calls the model directly | Rejected: a reviewer without a key cannot try it |
| B1 | Small backend + model provider API key in a secret store | Rejected: a long-lived secret to store and rotate |
| B2 | **Small backend + Claude on Amazon Bedrock, authorised by the Lambda's IAM role** | **Chosen:** no API key exists anywhere, one bill, one account |

## Flow
```
browser ── POST /api/suggest-mapping ──► CloudFront (dev) ──► API Gateway (HTTP API, throttled)
   │         header + ≤5 samples per column                          │
   │                                                                 ▼
   │                                                    Lambda: validate → daily cap → Bedrock
   ◄──────────── { suggestions: [{ columnIndex, role, reason }] } ───┘
user accepts ──► existing remapTable() ──► table re-extracted in the browser
```
Same origin (`/api/*` on the dev distribution), so no CORS.

## API contract
Request: `{ columns: [{ columnIndex, header, samples: string[] }], takenRoles: string[] }`
Response: `{ suggestions: [{ columnIndex, role, reason }] }`, where `role` is an existing `ColumnRole`
(`ignore` = "I don't know either").

Limits, checked on the server: ≤ 30 columns, ≤ 5 samples per column, ≤ 80 characters per cell, ≤ 16 KB body.
Errors: `400` invalid, `405` not POST, `429` throttled or daily cap reached, `502` model failure, `503` counter unreadable. Never `403`/`404`: the distribution
replaces those with the site's HTML error page.

## Model call
- Claude Opus 5.5 (`anthropic.claude-opus-5-5`) through the SDK's Bedrock Mantle client, effort `low`, one request, no tools.
- IAM: `bedrock-mantle:CreateInference` on `project/*`, condition `bedrock-mantle:Model` = that model. **Unverified:** how
  Mantle picks the project; check on the first live call. Opus 5.5 needs model access turned on in the account.
- No refusal fallback: a refused request is rare here and the user can still map by hand.
- Structured output: a JSON schema whose `role` is an enum of the known fields. The reply is validated again on the
  server and in the browser: unknown role or column index → dropped.
- Handle every stop reason: `refusal`, `max_tokens` and a schema failure (a `400` on Bedrock) all return `502`.
- Cell text is untrusted. It is passed as data, and the worst a hostile cell can do is produce a wrong suggestion that
  the user must still accept.

## Privacy (changes rule D1)
Today the app promises that files never leave the browser. With AI on, a few cell values do. So:
- Nothing is sent until the user presses the button and confirms a preview of the exact text.
- Only unread or low-confidence columns are eligible. Columns already mapped to serial, assigned-to, hostname or
  asset tag are never sent.
- **Remaining risk:** an unmapped column may itself hold names or serials; the app cannot know, that is why it is
  unmapped. The preview lets the user untick any column.
- The Lambda never logs bodies, headers or samples: only counts, latency, token usage and error type.
- **Retention:** Opus 5.5 is used because it does not require 30-day retention (Opus 5.6 does).

## Abuse and cost
The endpoint is public, so assume someone will script it.
- API Gateway throttle: 1 request/second, burst 5.
- Daily cap: 200 calls, one atomic conditional update on a DynamoDB counter. If the counter cannot be read, refuse.
- AWS budget alert by email.
- Estimate: about 1,500 input + 500 output tokens per call ≈ **$0.016** at Anthropic's list price ($4 / $20 per
  million). Bedrock's price for Opus 5.5 is **not confirmed** (regional endpoints cost 10% more than global). The cap
  bounds the worst day: `max_tokens` 3,000 (thinking included) × 200 calls ≈ $12 output + ≈ $1 input, about
  $13 a day at list price; a typical call costs about $0.02.

## Changes
| File | Change |
|---|---|
| `src/lib/ai/suggest-mapping.ts` (new) | Pick eligible columns, build the payload, validate the reply. Pure |
| `src/lib/ai/client.ts` (new) | The only file allowed to send data: one `fetch` to `/api/suggest-mapping`, with timeout and abort |
| `src/components/AiSuggest.tsx` (new) | Button, preview with checkboxes, suggestions with Accept / Reject |
| `src/components/FilePanel.tsx` | Render `AiSuggest` when the flag is on and a column is eligible |
| `src/components/UploadZone.tsx`, `src/app/page.tsx` | Privacy text says what AI sends, only when the flag is on |
| `services/suggest-mapping/` (new) | Lambda handler + tests; bundled by esbuild into `dist/` |
| `src/lib/ai/contract.ts` (new) | Request/reply shape and validation, shared by the browser and the Lambda |
| `package.json` | Dev dependencies `@anthropic-ai/bedrock-sdk`, `@aws-sdk/client-dynamodb`, `esbuild`; `e2e` builds with the flag on |
| `infra/ai-assist/template.yaml` (new) | SAM: HTTP API, Lambda, counter table, IAM role limited to one model, budget |
| `scripts/deploy.sh` | `dev` builds with `NEXT_PUBLIC_AI_ASSIST=on`; uat and prod build without it and fail if the AI code is in the build |
| `.claude/rules/data-and-env-safety.md` | D1: allow this one opt-in path. D3: name the build flag |

`ColumnMapping` and the other shared types do not change. An accepted suggestion shows "set by you", because the user
decided.

A stale reply is ignored: if the file was removed, replaced or remapped while waiting, the suggestion is dropped.

## Side effects
- **Contracts:** new public endpoint, dev only. **Security:** no key; IAM role can invoke one model and update one table.
- **User-visible:** nothing changes with the flag off. AI down, throttled or capped → a message, app works as today.
- **Promotion:** `deploy.sh` compares commits, not flags. After a merge, uat and prod get the code but not the button.
- **Build & deploy:** `NEXT_PUBLIC_AI_ASSIST` is optional; absent means off. The static export stays.

## AWS writes (each needs a go-ahead)
1. Turn on access to the model in Bedrock (account owner, console).
2. Deploy the SAM stack in us-east-1, profile `personal`, account 143954717338.
3. Add an `/api/*` behaviour to the **dev** distribution `E2Y5T59Z4G1G5Z` only.

## Rollback
Remove the `/api/*` behaviour, delete the stack, redeploy `main` to dev. uat and prod are never touched.

## Validation (outline; full cases after approval)
| Requirement | Layer |
|---|---|
| Flag off: no button and no request other than same-origin GETs (existing test must still pass) | e2e |
| Nothing is sent before the preview is confirmed; the payload equals the preview | e2e |
| Serial, assigned-to, hostname and asset-tag columns are never in the payload | unit |
| Unknown role, bad index or malformed reply is dropped | unit |
| Accept re-extracts the table; Reject changes nothing | e2e, stubbed API |
| Handler: oversized body 400, cap reached 429, model failure 502, no cell text in logs | unit |
| Live call on dev with `unseen_layout.csv` | manual: live third party |

Suggestion quality needs its own check: about 20 headers with known answers from the README's limitations (Vietnamese,
Japanese, Spanish), scored before and after prompt changes.

## Decisions (2026-12-25)
1. Model: Opus 5.5.
2. D1: a few cell values may leave the browser after the user confirms the preview.
3. Daily cap: 200 calls.
