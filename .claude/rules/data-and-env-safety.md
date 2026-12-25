# Data & Environment Safety — this project

This app has no backend and no data store. Its deployments are static builds on S3 + CloudFront in three
environments, dev → uat → prod (`docs/deploy.md`); each deploy needs the human's go-ahead and goes through
`scripts/deploy.sh`. Uploaded spreadsheets are parsed in the browser and never
sent anywhere. That narrows the blueprint's rule to four points:

- **D1** Files stay client-side. No change may upload, log or persist a user's file contents (no telemetry, no
  analytics, no `fetch` with file data). Only bundled samples under `public/samples/` are fetched. **One exception:**
  the dev-only AI suggestions (`src/lib/ai/client.ts`) may send the header and up to 5 clipped sample values of the
  columns the user ticked in a preview, never serial, hostname, asset-tag or assigned-to columns. Its Lambda logs no
  cell text. Any widening of what is sent needs the human's approval.
- **D2** Fixtures are synthetic or the provided samples. Never commit a real asset register: serials and owner
  names are personal/company data.
- **D3** The site needs no secrets. The one build flag is `NEXT_PUBLIC_AI_ASSIST` (`on` for dev, `off` for uat/prod,
  set by `scripts/deploy.sh`; unset means the button is hidden). The one secret is the OpenAI API key of the dev-only
  AI Lambda: it lives in AWS Secrets Manager (stack `asset-extractor-ai-dev`), is put in by the human through the
  console, and never appears in the repo, a chat, a log or a command. Any other env var or secret is a
  deploy-contract change and must be raised first (`test-strategy.md`, build & deploy contract).
- **D4** Exported CSV is untrusted output for spreadsheet apps: keep the formula-injection guard in `export.ts`.

The blueprint's environment matrix, write sessions and promotion rules do not apply here; `/apply` runs `local` only.
The `env-guard` hook blocks shell commands that read env files, secrets or the environment, and any direct command
against the deployment buckets (`s3://assets-…`): deploys go through `scripts/deploy.sh` only.
