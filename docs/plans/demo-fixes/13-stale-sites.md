# 13. Two older sites are still live with old data

**Priority**: before or right after the demo. **Effort**: 30 minutes. **Where**: CloudFront and S3 (account 317350860477, eu-north-1 buckets).

## What was found (checked 2026-11-27)

| Distribution | Name | Origin buckets | `meta.json` | Notes |
|---|---|---|---|---|
| `E37ISCN8OAV633` / `da6b86erd4ut9.cloudfront.net` | "static site (new design)" | `openelo-player-market-site-v2-b5a937` | `asOf 2026-11-24`, beta 0.2, 16,579 players | **The demo site.** No `/data/*` behaviour: data is read from S3 `data/` in the same bucket |
| `E1HDVEGBYWLRB0` / `d33o5l24hgk1zf.cloudfront.net` | "static site" | `openelo-player-market-site-c1098c` + EC2 | `asOf 2026-05-24`, beta 0.1, 15,688 players | Old navigation, May data |
| `E37IJEPY1B5VIL` / `d399w93ve8srbz.cloudfront.net` | "new UI (one navigation)" | `openelo-player-market-ui-c38160` + EC2 | same May data | |

All three answer HTTP 200 at `/`, are enabled, and are public. Both old ones route `data/*` to the EC2 `ec2-api` origin.

## Plan (reversible first)

1. **Bookmark** `https://da6b86erd4ut9.cloudfront.net/` and write it at the top of `docs/deploy-site.md`.
2. **Disable** the two old distributions (reversible, takes about 15 minutes to propagate):
   ```
   aws cloudfront get-distribution-config --id E1HDVEGBYWLRB0 > /tmp/d1.json   # edit Enabled=false, pass the ETag to update-distribution
   ```
   (Console: CloudFront, select, Disable.) Do the same for `E37IJEPY1B5VIL`.
3. Keep the old buckets for a week (they are the only copy of the May export and the previous UI), then archive to the private data bucket and delete.
4. Delete the distributions only after 7 days with no complaints (a deleted distribution cannot be restored, and its domain name is gone for good).
5. Optional: redirect old URLs to the new one with a CloudFront Function returning 302 (one-line function), if the old links were shared with anyone.
6. Each distribution costs nothing idle; the point is confusion and stale data, not money.

## Verify
`curl -I` on both old domains returns 403/disabled after propagation; the demo domain still returns 200.
