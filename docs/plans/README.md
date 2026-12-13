# OpenElo: demo fixes and go-live plans

Written 2026-11-27 from an audit of the live site (`da6b86erd4ut9.cloudfront.net`), its exported data, the repo
(`claude/candidate-formula` worktree plus the main checkout) and the AWS account. Everything here is a **plan**: no code
was changed, nothing was deployed.

## Part 1: fixes before the demo (`demo-fixes/`)

| # | Fix | Kind | Layer | Effort | Verdict from the investigation |
|---|-----|------|-------|--------|--------------------------------|
| 01 | [Home headline: wrong top mover and "Matchday 1"](demo-fixes/01-home-headline.md) | Must | export + loader | 3 h | Two separate bugs, both confirmed |
| 02 | [Club number differs on the player page](demo-fixes/02-club-number-mismatch.md) | Must | export + frontend | 3 h | Not a bug in the model: a 70% shrink that the page never explains and the transfer box ignores |
| 03 | [Goals and assists text](demo-fixes/03-goals-assists-text.md) | Must | export | 2 h | The numbers are importance-weighted sums, not counts; assists also disagree with the match rows |
| 04 | [Chart date labels overlap](demo-fixes/04-chart-date-labels.md) | Must | frontend | 1.5 h | One label per month over 5+ years, no spacing rule |
| 05 | [Waitlist stores nothing](demo-fixes/05-waitlist.md) | Must | config | 0.5 h (+1 h for own endpoint) | Confirmed: `waitlistUrl` empty, form still says "You're on the list" |
| 06 | [Age and nation empty](demo-fixes/06-age-nation.md) | Should | frontend (hide) or pipeline | 1 h hide / 1 day fill | Confirmed: `null` for all 16,579 players |
| 07 | [Cups shown as leagues](demo-fixes/07-cups-as-leagues.md) | Should | export | 2 h | 25 clubs, 1,023 players; Champions League ranked 6th of 12 leagues |
| 08 | [Goalkeepers and ±1,000 swings](demo-fixes/08-goalkeepers-and-swings.md) | Should | export | 3 h | Mostly **inactive players decaying**, not keepers; worst case has no parts |
| 09 | [Kane chart jump](demo-fixes/09-kane-chart-jump.md) | Should | frontend | 1.5 h | **Not an artefact**: it is Kane's transfer from Tottenham; the chart labels the line "Bayern" for all years |
| 10 | [Placeholder contact address](demo-fixes/10-contact-email.md) | Should | config | 0.25 h | Confirmed |
| 11 | [Live code is not on GitHub](demo-fixes/11-code-not-on-github.md) | Repo | git | 1 h | Confirmed: `claude/candidate-formula` has no remote branch, 25 changed files |
| 12 | [`.gitignore` deleted in main checkout](demo-fixes/12-gitignore-and-data-leak.md) | Repo | git | 0.5 h | Confirmed, and the repo is **public** |
| 13 | [Two stale sites still live](demo-fixes/13-stale-sites.md) | Hosting | AWS | 0.5 h | Both serve May data (`asOf 2026-05-24`) |
| 14 | [EC2 server may be unneeded](demo-fixes/14-ec2-instance.md) | Cost | AWS | 0.25 h | It is the origin of `data/*` for the two old sites only |
| 15 | [Site is public](demo-fixes/15-public-site-and-demo-day.md) | Risk | AWS | 0.5 h to 2 h | Confirmed: no function on the CloudFront distribution; includes the demo-day checklist |

## Part 2: from static JSON to a real backend (`backend/`)

| Doc | What it plans |
|-----|---------------|
| [00 Roadmap and go-live checklist](backend/00-roadmap-and-go-live.md) | Target architecture, phases, decisions the owner must make, rollback |
| [01 Postgres read path](backend/01-postgres-read-path.md) | Replace `data/*.json` on S3 with the `rating-service` read API over real tables |
| [02 Market service for real](backend/02-market-service.md) | Auth, share-to-player link, quotes, wiring `api.js` to `market-service` |
| [03 Dividend service for real](backend/03-dividend-service.md) | Build `dividend-service` from ADR-0019: pool, weights, daily payouts, reward index |
| [04 Infrastructure, CI and release](backend/04-infra-ci-release.md) | AWS sizing, secrets, backups, CI, staged rollout |

## Suggested order

1. **Today, no code needed**: 05 (pick a form service), 10, 13, 15 (hard reload and warm-up), 11 and 12 (protect the work).
2. **Next, one export-side change set** that fixes 01, 03, 07, 08 together in a `finalize` step applied both to a fresh export
   and to the existing export directory (so no multi-hour re-run is needed). Then 02, 04, 09 in the frontend.
3. **After the demo**: Part 2, starting with 01-postgres-read-path (smallest gap: `rating-service` and `published_docs`
   already exist), then dividend-service, then market-service wiring.

## Two things that differ from the audit text

- Fix 09: the +200 step is Kane moving from Tottenham (1,889) to Bayern (2,097) in August 2023. The data is right; the label is wrong.
- Fix 08: the worst "goalkeeper" numbers belong to players who stopped playing in covered leagues (Pitaluga's last match in
  the data is 2023-12-14). It is the inactivity decay, and it affects outfield players too.
- Fix 07: Shelbourne is in "Other", not in a cup league; the 25 cup-league clubs include Viking, Bodø/Glimt, Slavia Prague, Red Bull Salzburg.

## Project rules that apply to all of this

`CLAUDE.md` forbids an agent from running `deploy.sh`, `build.mjs --production`, `wrangler` or `netlify`, or from creating
`frontend/web/.publish-approved`. Every "publish" step in these plans is for the owner to run by hand. Run
`node --test frontend/web/build/guard.test.mjs` before committing under `frontend/web/`.
