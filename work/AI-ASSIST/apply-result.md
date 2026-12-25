# Apply result: AI-ASSIST

Env: local only. Branch `feat/ai-assist`, nothing committed. No AWS resource was created or changed.

## What changed
- **Browser:** `src/lib/ai/contract.ts` (shared request/reply validation and output schema), `suggest-mapping.ts`
  (eligible columns, never-send roles, payload builder, build flag), `client.ts` (the single `fetch`),
  `src/components/AiSuggest.tsx` (Ask AI → preview with checkboxes → Accept / Reject), wired into `FilePanel.tsx`;
  privacy text in `UploadZone.tsx` and `page.tsx` changes only when the flag is on.
- **Lambda:** `services/suggest-mapping/` with `core.ts` (HTTP handling, injected I/O), `model.ts` (prompt,
  structured output, reply checks), `counter.ts` (one conditional DynamoDB update per call), `handler.ts` (wiring),
  `build.mjs` (esbuild bundle to `dist/`, git-ignored).
- **Infra:** `infra/ai-assist/template.yaml` (HTTP API with throttle, Lambda, counter table, log retention, budget).
- **Build/deploy:** `scripts/deploy.sh` builds dev with the flag `on`, uat/prod with `off`, and blocks a uat/prod
  build that contains the AI code. `npm run e2e` builds with the flag on. `build:lambda` script added.
- **Dependencies (dev only, pinned):** `@anthropic-ai/bedrock-sdk` 1.4.2, `@anthropic-ai/sdk` 1.25.0,
  `@aws-sdk/client-dynamodb` 3.1197.0, `esbuild` 0.28.2. None ships in the static site.
- **Rules and docs:** D1 exception and D3 flag in `data-and-env-safety.md`, `CLAUDE.md`, `nextjs-coder.md`,
  README AI section, `docs/deploy.md` setup/rollback.

## Verification (2026-12-25)
| Check | Command | Result |
|---|---|---|
| Clean install | `npm ci` | 0 vulnerabilities |
| Lint | `npm run lint` | clean |
| Typecheck | `npm run typecheck` | clean |
| Unit | `npm test` | 238 passed, 1 skipped (190 before + 48 new) |
| Browser (flag on) | `npm run e2e` | 20 passed (14 existing + 6 new) |
| Browser (flag off, as uat/prod) | `npm run e2e:prod` | 14 passed |
| Flag off build | `NEXT_PUBLIC_AI_ASSIST=off npm run build` then grep for the endpoint | 0 files (unset: 1, on: 1) |
| Lambda bundle | `npm run build:lambda`, call with a GET | loads, answers 405 |
| Template | `sam validate --lint` | valid |

Seen red (E3), each restored afterwards: serial removed from never-send; second-serial guard removed; unticked
columns sent; cap ignored; counter error treated as room; error text logged; `max_tokens` reply accepted;
stale-answer check removed (browser test); user-set "ignore" offered; suggestions kept after a re-upload
(browser test).

## Independent review
Verdict WARN, nothing blocking. Fixed: `max_tokens` 8,000 → 3,000 (worst day ≈ $13, was ≈ $32); one 20 s attempt
instead of 25 s + a retry inside a 29 s limit; error logs keep class names (`keepNames`) and add the stop reason,
restricted to snake_case codes (a test caught free text getting through the first version); route `ANY` so the
405 is reachable; user-set columns are no longer offered; suggestions drop when a re-upload changes the values;
the browser checks the 16 KB limit in bytes before sending; flag-off browser run added (`npm run e2e:prod`).
Left as is: the `execute-api` URL stays reachable without CloudFront (throttle and cap still apply); the log group
in the template fails to create if the function ran before it existed (first deploy creates it first).

TC status: TC-01–TC-16 and TC-19–TC-23 pass (TC-11 moved to the browser layer). TC-17 checked by the grep above.
TC-18 not run: needs the AWS stack.

## Not done / unverified
- AWS steps in `docs/deploy.md` (model access, stack, `/api/*` behaviour): each needs a go-ahead.
- Mantle IAM: how a request picks its `project` resource is unconfirmed; the policy allows `project/*` limited to
  the Opus 5.5 model by condition.
- Bedrock price for Opus 5.5 not confirmed.
- The budget alert is account-wide (the account has other workloads).
- No refusal fallback; a refusal returns 502 and the user maps by hand.

## Rollback
Code: drop the branch (never merged). Deployed: see `docs/deploy.md` → AI suggestions backend → Rollback.

## Model change (2026-12-25, later)
Claude models on Bedrock were `NOT_AUTHORIZED` with the agreement `NOT_AVAILABLE` (use-case form needed); OpenAI
gpt-oss-120b showed the agreement `AVAILABLE`. On the human's choice the Lambda now calls
`openai.gpt-oss-120b-1:0` through the Bedrock Converse API (`@aws-sdk/client-bedrock-runtime`) with a JSON-schema
`outputConfig`; IAM is `bedrock:InvokeModel` on that one model. The Anthropic SDK dependencies were removed.
Everything else (UI, preview, never-send rules, counter, logging) is unchanged.
Unverified until the first live call: Marketplace acceptance on first call, `outputConfig` support for this model,
its price.

## Provider change: OpenAI API (2026-12-25, later still)
The first live Bedrock call failed with `ValidationException: Operation not allowed`, and every model in the
account (Amazon Nova, Llama, gpt-oss, Claude) reports `NOT_AUTHORIZED`: Bedrock is not enabled for the account.
On the human's choice (OpenAI, API key) the Lambda now calls the OpenAI Chat Completions API (`openai` SDK 7.82.1,
model `gpt-5.4-mini`, `reasoning_effort: low`, `max_completion_tokens` 3000, strict JSON-schema
`response_format`, timeout 20 s, no retries). The key lives in a Secrets Manager secret created by the stack with a
random placeholder; the human puts the real key in through the console. `services/suggest-mapping/secret.ts`
reads it once per container, refuses anything not starting with `sk-` (logged as `secret_not_set`, answered 502)
and does not cache a failed read. IAM: `secretsmanager:GetSecretValue` on that secret only; no Bedrock permission.
D3 amended for this one secret. Unverified until the first live call: the model id and strict-schema support for
this key's project, and the OpenAI price; an OpenAI project usage limit is recommended in `docs/deploy.md`.
