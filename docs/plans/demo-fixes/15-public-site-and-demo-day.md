# 15. The site is public, and the demo-day checklist

**Priority**: risk. **Effort**: 30 minutes (keep it quiet) to 2 h (add a gate). **Where**: CloudFront `E37ISCN8OAV633`.

## What was found
- `get-distribution-config`: default behaviour has `FunctionAssociations: 0`, no Lambda@Edge listed, and no WAF check was possible with the current permissions. Anyone with `https://da6b86erd4ut9.cloudfront.net` sees the real data. (The Caddyfile comment on the old stack says "the password gate is in CloudFront"; this distribution has none.)
- The pages are `noindex, nofollow` and `robots.txt` blocks all crawlers, so search engines will not list it, but a shared link works for everyone.
- The data is derived from scraped Transfermarkt data (`load_research.py`: "private use only", ADR-0017 open point 1: **data licence not settled**). Publishing real ratings is gated by `frontend/web/.publish-approved`, which the owner creates by hand. The current S3-hosted site was uploaded without that gate.

## Options
1. **Keep the link private** (zero work): do not put it on slides; share only by message to the people in the room.
2. **Basic-auth CloudFront Function** (about 30 minutes): a viewer-request function that checks an `Authorization: Basic ...` header against a constant and returns 401 otherwise. Free tier covers it. One password for the demo audience; remove after.
3. **Signed cookies / Cognito** (half a day): only if the site stays closed for weeks.

Recommended: 2 for the demo window, then follow `docs/deploy-site.md` and the data-licence decision before any public launch.

## Demo-day checklist
- [ ] Hard reload (Ctrl+Shift+R) on the presenting machine; the old `site.js` from the morning of 2026-11-27 may be cached (`Cache-Control` on S3 objects; check the `_headers`/metadata, and `aws cloudfront create-invalidation --paths "/*"` after the last upload).
- [ ] Open the site once 10 minutes before (first load 1 to 3 s: the 3D scene and `rankings.json` at 4.1 MB, `search.json` 1.9 MB). Consider gzip/brotli: confirm CloudFront "Compress objects automatically" is on, which cuts `rankings.json` by about 80%.
- [ ] Present from the bookmarked `da6b86erd4ut9` URL only (13).
- [ ] Phone layout: **not yet checked**. Resize to 390 px (the browser window would not shrink); test `mobile.css` on the player, rankings, compare and trade pages, or demo desktop only.
- [ ] Run the checks from each fix: home headline, Kane page (numbers add up, chart labels), leagues list, rankings bottom, waitlist submit, contact address.
- [ ] Network fallback: keep a local preview ready (`node frontend/web/build/build.mjs` then `python3 -m http.server`; a preview is always noindex and safe) in case the venue Wi-Fi blocks CloudFront.
- [ ] Do not run production builds, `deploy.sh` or create the approval file on the day (project rules).
