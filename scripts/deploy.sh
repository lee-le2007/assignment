#!/usr/bin/env bash
# Publish the static build to one environment.
#
#   scripts/deploy.sh <dev|uat|prod> --preflight   checks only, uploads nothing
#   scripts/deploy.sh <dev|uat|prod>               checks, lint, test, build, upload, invalidate, verify
#
# Promotion: dev takes any pushed commit; uat takes origin/main once dev runs it; prod takes origin/main once uat runs it.
set -euo pipefail

ACCOUNT=143954717338
AWS_PROFILE_NAME=personal

ENV_NAME="${1:-}"
MODE="${2:-deploy}"
case "$ENV_NAME" in
  dev)  HOST=assets-dev.nhutfessional.com; BUCKET=assets-dev-nhutfessional-143954717338; DIST=E2Y5T59Z4G1G5Z; FROM=""    ;;
  uat)  HOST=assets-uat.nhutfessional.com; BUCKET=assets-uat-nhutfessional-143954717338; DIST=E1L2WDEFLMRIVH; FROM=dev   ;;
  prod) HOST=assets.nhutfessional.com;     BUCKET=assets-nhutfessional-143954717338;     DIST=E1ECV76WKVHIDE; FROM=uat   ;;
  *) echo "usage: scripts/deploy.sh <dev|uat|prod> [--preflight]" >&2; exit 64 ;;
esac
case "$MODE" in deploy|--preflight) ;; *) echo "unknown option: $MODE" >&2; exit 64 ;; esac

fail() { echo "BLOCKED: $*" >&2; exit 1; }
aws_() { AWS_PROFILE="$AWS_PROFILE_NAME" aws "$@"; }
host_of() { case "$1" in dev) echo assets-dev.nhutfessional.com ;; uat) echo assets-uat.nhutfessional.com ;; esac; }

cd "$(git rev-parse --show-toplevel)"

# 1. The site must match a pushed commit.
DIRTY=$(git status --porcelain)
[ -z "$DIRTY" ] || fail "working tree is not clean; commit, stash or restore these first:
$DIRTY"
git fetch --quiet origin
SHA=$(git rev-parse HEAD)
if [ "$ENV_NAME" = dev ]; then
  [ -n "$(git branch -r --contains "$SHA")" ] || fail "HEAD $SHA is not on any origin branch; push it first"
else
  [ "$SHA" = "$(git rev-parse origin/main)" ] || fail "$ENV_NAME deploys origin/main only; HEAD is $SHA"
fi

# 2. Promotion: the previous environment must already run this exact commit.
if [ -n "$FROM" ]; then
  FROM_HOST=$(host_of "$FROM")
  # A failed read is not "absent": any curl error blocks the promotion.
  FROM_SHA=$(curl -fsS --max-time 15 "https://$FROM_HOST/version.txt") \
    || fail "could not read https://$FROM_HOST/version.txt; deploy $FROM first"
  [ "$FROM_SHA" = "$SHA" ] || fail "$FROM runs ${FROM_SHA:0:7}, not ${SHA:0:7}; deploy and check $FROM first"
fi

# 3. Right AWS account.
GOT_ACCOUNT=$(aws_ sts get-caller-identity --query Account --output text) \
  || fail "AWS profile '$AWS_PROFILE_NAME' is not usable (run: aws configure --profile $AWS_PROFILE_NAME)"
[ "$GOT_ACCOUNT" = "$ACCOUNT" ] || fail "profile '$AWS_PROFILE_NAME' is account $GOT_ACCOUNT, expected $ACCOUNT"

LIVE_SHA=$(curl -fsS --max-time 15 "https://$HOST/version.txt" 2>/dev/null || echo "none")
echo "env:      $ENV_NAME  (https://$HOST)"
echo "commit:   $(git log -1 --format='%h %s')"
echo "live now: ${LIVE_SHA:0:7}"
echo "target:   s3://$BUCKET  ·  CloudFront $DIST  ·  account $ACCOUNT"
[ "$MODE" = --preflight ] && { echo "preflight OK"; exit 0; }

# 4. Gates and build.
npm run lint
npm test
rm -rf out
# AI suggestions are dev-only. "off" (not just unset) lets the build drop the AI code entirely.
if [ "$ENV_NAME" = dev ]; then AI_FLAG=on; else AI_FLAG=off; fi
NEXT_PUBLIC_AI_ASSIST="$AI_FLAG" npm run build
if [ "$AI_FLAG" = off ] && grep -rqF "/api/suggest-mapping" out; then
  fail "the $ENV_NAME build contains the AI code; it must be built with NEXT_PUBLIC_AI_ASSIST=off"
fi
echo "$SHA" > out/version.txt
echo "files:    $(find out -type f | wc -l | tr -d ' ')"

# 5. Upload hashed assets first so new HTML never points at missing chunks, then the rest.
aws_ s3 sync out/_next/static "s3://$BUCKET/_next/static" \
  --cache-control "public, max-age=31536000, immutable" --only-show-errors
aws_ s3 sync out "s3://$BUCKET" --exclude "_next/static/*" --cache-control "no-cache" --delete --only-show-errors
INV=$(aws_ cloudfront create-invalidation --distribution-id "$DIST" --paths "/*" --query Invalidation.Id --output text)
aws_ cloudfront wait invalidation-completed --distribution-id "$DIST" --id "$INV"

# 6. Verify the live site.
check() { [ "$2" = "$3" ] && echo "ok    $1" || { echo "FAIL  $1: got '$2', expected '$3'"; FAILED=1; }; }
FAILED=0
check "index 200"             "$(curl -s -o /dev/null -w '%{http_code}' "https://$HOST/")" 200
check "version.txt = commit"  "$(curl -fsS "https://$HOST/version.txt")" "$SHA"
check "http -> https"         "$(curl -s -o /dev/null -w '%{http_code}' "http://$HOST/")" 301
check "unknown path 404"      "$(curl -s -o /dev/null -w '%{http_code}' "https://$HOST/__missing__")" 404
check "bucket not public"     "$(curl -s -o /dev/null -w '%{http_code}' "https://$BUCKET.s3.us-east-1.amazonaws.com/index.html")" 403
CHUNK=$(grep -oE '/_next/static/[^"]+\.js' out/index.html | head -1)
check "chunk $CHUNK cached"   "$(curl -sSI "https://$HOST$CHUNK" | grep -i '^cache-control' | tr -d '\r' | cut -d' ' -f2-)" \
  "public, max-age=31536000, immutable"
[ "$FAILED" = 0 ] || fail "live checks failed on $HOST"
echo "deployed ${SHA:0:7} to https://$HOST"
