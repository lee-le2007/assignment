# Deploy

The app is a static export (`output: "export"` in `next.config.ts`): no server, no API, no env vars. Each environment
is a private S3 bucket served through its own CloudFront distribution.

```
browser ──HTTPS──► CloudFront (TLS via ACM *.nhutfessional.com) ──OAC-signed GET──► S3 (private bucket)
```

Uploaded spreadsheets are still parsed in the browser. CloudFront only serves the page, its JS/CSS and the bundled
samples; nothing a user drops in is sent to it.

## Environments

| Env | URL | Deploys | Promotion gate |
|---|---|---|---|
| dev | https://assets-dev.nhutfessional.com | any pushed commit, any branch | none |
| uat | https://assets-uat.nhutfessional.com | `origin/main` | dev serves the same commit |
| prod | https://assets.nhutfessional.com | `origin/main` | uat serves the same commit |

Each deploy writes `/version.txt` (the full commit hash), which is how the gate and anyone else can tell what is live.

## Resources (AWS account 143954717338, us-east-1)

| | dev | uat | prod |
|---|---|---|---|
| S3 bucket | `assets-dev-nhutfessional-143954717338` | `assets-uat-nhutfessional-143954717338` | `assets-nhutfessional-143954717338` |
| Origin Access Control | `E1PQPVKGN80IQR` | `E3LZ0HV0N3MKPT` | `E1BY6NKCVFM6I5` |
| CloudFront distribution | `E2Y5T59Z4G1G5Z` (`d2gqumtudhon6.cloudfront.net`) | `E1L2WDEFLMRIVH` (`d208k4fzlg10fh.cloudfront.net`) | `E1ECV76WKVHIDE` (`d2uqieyz839vrd.cloudfront.net`) |
| Route 53 (A + AAAA alias) | `assets-dev.nhutfessional.com` | `assets-uat.nhutfessional.com` | `assets.nhutfessional.com` |

Same settings in every environment:
- **Bucket:** all public access blocked, owner-enforced, SSE-S3. Policy `AllowCloudFrontRead` grants `s3:GetObject`
  to that environment's distribution only (`AWS:SourceArn`).
- **Distribution:** HTTPS only (HTTP → 301), HTTP/2+3, IPv6, `PriceClass_100`, managed `CachingOptimized` and
  `SecurityHeadersPolicy`, 403/404 → `/404.html`.
- **Certificate:** the existing `nhutfessional.com` + `*.nhutfessional.com` ACM certificate, shared with other
  subdomains. It was not created for this app.

## Release

```bash
scripts/deploy.sh dev --preflight     # checks only
scripts/deploy.sh dev                 # then uat, then prod, checking each site in between
```

The script refuses a dirty tree, an unpushed commit, a non-`main` commit for uat/prod, a skipped stage, or an AWS
profile that is not account 143954717338. It then runs lint, tests and build, uploads `_next/static/*` with
`max-age=31536000, immutable` (file names carry a content hash) before everything else with `no-cache`, invalidates
CloudFront and checks the live site.

## Rollback

Deploy the previous good commit the same way. For uat/prod it must be on `origin/main`, so revert and push first.

## AI suggestions backend (dev only)

The dev build shows "Ask AI" (`NEXT_PUBLIC_AI_ASSIST=on`, set by `scripts/deploy.sh`); uat and prod are built with
`off` and the deploy fails if the AI code is in their bundle. The backend is one SAM stack,
`infra/ai-assist/template.yaml`: HTTP API (1 request/s, burst 5) → Lambda → OpenAI API (`gpt-5.4-mini`), with the
API key in AWS Secrets Manager, plus a DynamoDB counter (200 calls per UTC day) and a monthly cost alert.

Each step changes the AWS account and needs the human's go-ahead:

1. Build and deploy the stack (Bedrock is not used: model access is not enabled for this account):
   ```bash
   npm run build:lambda
   sam deploy -t infra/ai-assist/template.yaml --stack-name asset-extractor-ai-dev --region us-east-1 \
     --profile personal --capabilities CAPABILITY_IAM --resolve-s3 --parameter-overrides AlertEmail=<email>
   ```
2. Put the OpenAI API key in the secret named by the stack's `OpenAiKeySecretArn` output: AWS console → Secrets
   Manager → that secret → Retrieve secret value → Edit → plaintext, the key alone. The key never goes in the repo,
   a chat or a shell command. Until it is set, the Lambda answers 502 and logs `secret_not_set`. To rotate, put the
   new key the same way; running containers pick it up on their next cold start.
3. On the **dev** distribution `E2Y5T59Z4G1G5Z` only: add an origin for the stack's `ApiDomain` output (HTTPS only)
   and a behaviour `/api/*` → that origin, all HTTP methods, managed `CachingDisabled` and
   `AllViewerExceptHostHeader` policies. The distribution's 403/404 → `/404.html` rule also covers `/api/*`; the
   handler answers 200/400/405/429/502/503, so nothing it says is replaced. API Gateway can still answer 500/503 if
   the Lambda itself fails; the app shows its generic "AI could not answer" message for those.
4. Check: `curl -s -o /dev/null -w '%{http_code}' -X POST https://assets-dev.nhutfessional.com/api/suggest-mapping -d '{}'`
   answers `400`, then try "Ask AI" on the dev site.

Cost bound: the counter caps calls at 200 a day and each call at 3,000 output tokens. Also set a monthly usage
limit on the OpenAI project that owns the key; the AWS budget alert does not see OpenAI charges.

Rollback: revoke the key in the OpenAI dashboard, remove the `/api/*` behaviour and origin, `sam delete --stack-name asset-extractor-ai-dev --profile personal`,
then deploy `main` to dev. uat and prod are not involved.

## Tear down (per environment)

1. Delete the Route 53 A and AAAA records.
2. Disable the distribution, wait until it is deployed, then delete it.
3. Delete its Origin Access Control.
4. Empty and delete its bucket.

The ACM certificate is shared with other sites; leave it.
