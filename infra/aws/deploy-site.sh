#!/usr/bin/env bash
# Publish the static site (frontend/web/site) to S3 and clear the CloudFront cache.
#
# Needs an AWS CLI session (e.g. `aws login`) and two settings, not secrets:
#   SITE_BUCKET   the S3 bucket that holds the site
#   SITE_DIST_ID  the CloudFront distribution id in front of it
#
#   SITE_BUCKET=... SITE_DIST_ID=... infra/aws/deploy-site.sh
set -euo pipefail

: "${SITE_BUCKET:?set SITE_BUCKET}"
: "${SITE_DIST_ID:?set SITE_DIST_ID}"

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SITE="$ROOT/frontend/web/site"
DESIGN="$ROOT/frontend/web/design"

# The site is the folder's contents minus docs. --delete removes files that no longer exist locally,
# but keeps design/ (published separately below).
aws s3 sync "$SITE" "s3://$SITE_BUCKET/" \
  --delete \
  --exclude "*.md" --exclude "*Zone.Identifier" --exclude ".DS_Store" \
  --exclude "design/*" \
  --only-show-errors

# scene.js imports ../design/stadium.js, which lives outside site/. Publish it at /design/stadium.js.
aws s3 cp "$DESIGN/stadium.js" "s3://$SITE_BUCKET/design/stadium.js" \
  --content-type "text/javascript" --only-show-errors

aws cloudfront create-invalidation --distribution-id "$SITE_DIST_ID" --paths "/*" \
  --query 'Invalidation.[Id,Status]' --output text
echo "Deployed. Cache clears in about a minute."
