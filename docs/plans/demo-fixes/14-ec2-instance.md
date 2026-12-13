# 14. The EC2 server may no longer be needed

**Priority**: cost, after 13. **Effort**: 15 minutes. **Where**: EC2 `i-0f504d75e79907645` (`openelo-origin`, `t4g.small`, public IP 13.49.64.135, running since 2026-11-25).

## What was found
- The instance is the `ec2-api` origin for `data/*` of the two **old** distributions only (see 13). The new distribution reads `data/` from S3 and has no EC2 origin.
- Port 80 direct from the internet gets no answer (`curl` to the public IP timed out), consistent with the Caddy rule that only requests carrying the CloudFront secret header pass.
- Cost Explorer for November shows effectively zero (credits), so the "about US$18 a month" is a list-price estimate for after credits end.
- `infra/aws/` (main checkout, untracked) contains the Compose stack (caddy, rating-service, postgres) that was running here; **this is also the seed of the production backend** (see `backend/04`).

## Options
| Option | Do this | Cost | Risk |
|---|---|---|---|
| Stop | `aws ec2 stop-instances --instance-ids i-0f504d75e79907645` | EBS only, about $1 to 2 a month | The old sites' data stops working (intended); start again in a minute |
| Keep | nothing | about $18 a month after credits | none |
| Terminate | after backup | $0 | loses the Postgres volume: dump `published_docs` first |

## Plan
1. After 13 (old sites disabled), `pg_dump` the `ratings` and `market` databases from the box to the private bucket (`docker exec ... pg_dump`), then **stop** (not terminate) the instance.
2. Decide at the start of the backend work (backend/01) whether this box becomes the pilot server or is replaced: a 2 GB `t4g.small` is too small for rating + market + dividend + Postgres + Redis (see `backend/04` memory budget).
3. If it stays stopped for 30 days with no use, snapshot the volume and terminate.
4. Release or keep the public IP: an unattached Elastic IP is billed; this one is the auto-assigned address (check `describe-addresses` to be sure nothing is allocated).

## Verify
`describe-instances` shows `stopped`; the demo site still loads (it never depended on the box).
