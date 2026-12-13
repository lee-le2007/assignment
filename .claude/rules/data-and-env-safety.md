# Data & Environment Safety — this project

This app has no backend and no data store. Its deployments are static builds on S3 + CloudFront in three
environments, dev → uat → prod (`docs/deploy.md`); each deploy needs the human's go-ahead and goes through
`scripts/deploy.sh`. Uploaded spreadsheets are parsed in the browser and never
sent anywhere. That narrows the blueprint's rule to four points:

- **D1** Files stay client-side. No change may upload, log or persist a user's file contents (no telemetry, no
  analytics, no `fetch` with file data). Only bundled samples under `public/samples/` are fetched.
- **D2** Fixtures are synthetic or the provided samples. Never commit a real asset register: serials and owner
  names are personal/company data.
- **D3** No env vars or secrets are needed. A change that introduces one is a deploy-contract change and must be
  raised first (`test-strategy.md`, build & deploy contract).
- **D4** Exported CSV is untrusted output for spreadsheet apps: keep the formula-injection guard in `export.ts`.

The blueprint's environment matrix, write sessions and promotion rules do not apply here; `/apply` runs `local` only.
The `env-guard` hook blocks shell commands that read env files, secrets or the environment, and any direct command
against the deployment buckets (`s3://assets-…`): deploys go through `scripts/deploy.sh` only.
