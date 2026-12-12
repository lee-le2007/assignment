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

## Tear down (per environment)

1. Delete the Route 53 A and AAAA records.
2. Disable the distribution, wait until it is deployed, then delete it.
3. Delete its Origin Access Control.
4. Empty and delete its bucket.

The ACM certificate is shared with other sites; leave it.
