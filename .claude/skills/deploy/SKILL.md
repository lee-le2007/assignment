---
name: deploy
description: Use to publish the static build to an environment — dev (assets-dev), uat (assets-uat) or prod (assets.nhutfessional.com) — on S3 + CloudFront. Triggers on "deploy", "publish", "release", "promote", "push to dev/uat/prod". Never part of /apply.
---

# Deploy (dev → uat → prod)

The work is done by `scripts/deploy.sh`: checks, lint, test, build, upload, invalidation and live checks are code,
not prose (EC5). This skill decides the environment, gets the human's "go" and reports. Resources, cache rules,
rollback and tear-down are in `docs/deploy.md`.

| Env | URL | Takes | Promotion gate (checked by the script) |
|---|---|---|---|
| dev | https://assets-dev.nhutfessional.com | any pushed commit, any branch | none |
| uat | https://assets-uat.nhutfessional.com | `origin/main` only | dev already serves this commit (`/version.txt`) |
| prod | https://assets.nhutfessional.com | `origin/main` only | uat already serves this commit (`/version.txt`) |

## NOT this skill if
- The change is not committed and pushed → `/self-review`, commit, push first. The script refuses a dirty tree.
- You want to create or change AWS resources (bucket, distribution, DNS) → infrastructure work: propose it, get
  approval step by step, then update `docs/deploy.md` and the table in `scripts/deploy.sh`.

## Step 1 — Pick the environment
The one the human named. If none: dev. Never jump a stage; to reach prod, deploy dev, then uat, then prod,
with a check of each site in between.

## Step 2 — Preflight
`scripts/deploy.sh <env> --preflight`. It checks: clean tree, commit pushed (and equal to `origin/main` for uat/prod),
the previous stage runs this commit, AWS profile `personal` is account `143954717338`. It prints the commit, what is
live now and the target. `BLOCKED` → report the reason as printed; do not work around it (no `--force`, no other profile,
no manual `aws s3 sync`).

## Step 3 — Confirm
Show the preflight output and wait for "go". A "go" covers one environment only.

## Step 4 — Deploy
`scripts/deploy.sh <env>` (run it in the background: the CloudFront invalidation takes a few minutes).
It runs lint, tests and build, writes `version.txt`, uploads hashed assets before HTML, invalidates CloudFront and
checks the live site: index 200, `version.txt` = commit, http→https 301, unknown path 404, bucket 403, chunk cached.

## Step 5 — Browser check (dev and uat)
Open the site, load a sample, check the console and network: assets extracted, no errors, no request carrying
file data (D1).

## Step 6 — Report
Env, commit, the script's check lines, the browser check, anything skipped. Apply `secrets-and-output.md`.

## Red flags
- Deploying uat/prod without the previous stage having served the same commit.
- Any upload outside the script, or with an AWS profile other than `personal`.
- "Deployed" without the live checks passing.

## Rollback
Check out the previous good commit and deploy it the same way (for uat/prod it must be on `origin/main`;
otherwise use `git revert` and push).

## Next step
After dev passes its checks, promote the same commit: `/deploy uat`, then `/deploy prod`, each with its own "go".
