# Status after the code fixes (2026-12-13)

Nothing is committed, pushed or deployed. The patched export is in `frontend/web/site/data/` (gitignored, 424 MB); the live site still serves the old data and old code until the owner uploads.

## Done in code
| # | What changed | Where | Checked how |
|---|---|---|---|
| 01 | Story and risers/fallers only from players who played (2+ matches in 30 days, top 1,000 or 10+ appearances), story prefers top 3,000 and at most +100; matchday from games played (11, not 1); home page falls back to "Week of" | `pipeline/finalize.py`, `export.py`, `index.html` | Run on the live export; page loaded in a browser |
| 02 | `clubs.json` and player club get `base` (70% rule); transfer box, stage line and club text use it; `meta.json` records weight and anchor | `finalize.py`, `player.js` | Kane: 1,958 everywhere, 2,467 - 1,958 = +509; page loaded |
| 03 | Goal text states real counts and a rate per 90 | `finalize.py` | No explain text has 3+ decimals in 16,579 docs |
| 04 | Axis labels: calendar step by span, 46 px minimum gap | `site.js` | Kane charts show 2021 to 2026, no overlap (screenshot) |
| 05 | Waitlist, header and sheet buttons are removed when `waitlistUrl` is empty | `site.js`, `about.html` | Pages loaded: none shown |
| 06 | Age and nation filled from the research store (age only); age column and filter hide when empty | `finalize.py --people`, `rankings.html` | 10,955 ages in rankings |
| 07 | Champions/Europa/Conference clubs become "Other"; leagues list has the 10 real leagues; exporter assigns domestic leagues only | `finalize.py`, `export.py`, `club.html` | `leagues.json` lists 10 |
| 08 | Players with no match in 240 days, or a regular starter with selection of -450 or worse (4 players), are not ranked; ranks recomputed; "season" is since 1 July; inactive page shows a note | `finalize.py`, `player.js` | Rankings 10,577 players, lowest 756; Pitaluga page shows the note |
| 09 | A club change (step of 80+ in the club line) draws a marker and breaks the grey line | `player.js`, `site.js` | Kane chart shows "Joined Bayern Munich" |
| 10 | The placeholder address is replaced by plain text when `contactEmail` is empty | `site.js` | About page has no "example" |
| 12 | Main checkout `.gitignore` restored; `research/data/raw` (symlink), `pipeline/*.pkl` and `research/data/*.sqlite3` added to the ignore list here | both checkouts | `git status` |

`node --test frontend/web/build/guard.test.mjs` passes (40/40) with Node 20.

## Not verified
- `export.py` changes (league assignment, matchday, finalize hook) were only compiled, not run: pandas is not installed in this shell and the database containers are stopped. The same rules were applied and checked through `finalize.py`.
- Phone layout (390 px): not checked.
- The finalize pass was run only on the 2026-11-24 export.

## Needs the owner (cannot be done with code)
1. Upload the patched `data/` and the changed site files, then invalidate CloudFront (AWS session has expired: `aws login`; project rules forbid agents from deploying).
2. 05: create a form (Formspree or similar) and set `waitlistUrl`; 10: pick a contact address and set `contactEmail`.
3. 11: commit and push `claude/candidate-formula` (the `.pkl` files and the symlink are now ignored).
4. 13, 14, 15: disable the two old CloudFront distributions, stop the EC2 instance, add a password gate or keep the link private.
5. Decisions in `backend/00-roadmap-and-go-live.md` before any backend work: data licence, identity provider, stake split, dividend constants, hosting size.
6. Model-level issue left: some goalkeepers still carry very negative selection terms (4 are hidden). A real fix is a formula change in `research/`, not a patch.
