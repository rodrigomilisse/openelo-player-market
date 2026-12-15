# Feature comparison: deployed stadium site vs this app

Compared on 5 December 2026, and again after the deployed site's update that day (commit `fde08e6`: accounts, real daily dividends). Rows marked **Done** were brought over on the owner's go-ahead the same day; the rest are still to decide.

- **Deployed:** https://d399w93ve8srbz.cloudfront.net, built from branch `claude/beta-launch`
  (all 24 site files are byte-identical to `frontend/web/site/` on that branch).
- **This app:** `frontend/app/` on `claude/awesome-dirac-3plf68`, direction C, previewed at
  https://claude.ai/artifact/M1fAVyKFPkauGx4qDkUiSB

## Only on the deployed site

| Area | Feature | This app today |
|---|---|---|
| Data | Connected to the backends: ratings from rating-service (`/ratings`), the play market from market-service (`/api`). The server grants the 1,000 starting credits and holds positions, orders, activity and the watchlist. | Mock world only; the play wallet lives in the browser |
| Data | Banner with three modes: mock data, research preview, beta | One "mock data" label |
| Market rules | No redemption and no share term (ADR-0021, 3 Dec): the Matures column and the three-year text are gone; sales go only to fans' bids | **Done 5 Dec:** no Matures column, no three-year text; the player page and How it works say shares are never bought back |
| Trade | When no fan is bidding for the rest, "List the other N at my price" | **Done 5 Dec:** the sell summary says how many would stay unsold and offers "List the other N at my price" (or "List N shares at my price" when nobody bids), which opens the limit order with the shares filled in |
| Trade | Open orders listed (with Cancel) on the trade page itself | Only in Portfolio |
| Trade | Order book "All" to show the full depth | Top 4 on each side |
| Trade | Slide to confirm | Hold to confirm |
| Rankings | "Inactive players" box: players with no match in 365 days, unranked, greyed and tagged; the player page says so too | **Done 5 Dec, same rule as deployed:** the box, greyed and tagged unranked rows, the player-page notice and the URL setting are wired; like the deployed site it needs live ratings, so with mock data the box shows as unavailable |
| Rankings | The view is kept in the URL (what, sort, name, league, club, watched, inactive), so it can be linked | **Done 5 Dec:** `#rankings--by-…--sort-…--q-…--league-…--club-…--pos-…--age-…--watched--mine--inactive`; a plain Rankings link starts fresh; name search ignores accents |
| Rankings | Clubs tab sortable (rating, last match, points) | Clubs by rating only |
| Rankings | Age bands: 21 and under, 23 and under, 30 and over | 21 and under, 22 to 27, 28 and over |
| Player | "How his rating adds up" section | One line under the breakdown |
| Player | Matches: Last 10 or Season | First 6, or all |
| Player | "Linked with" club chips in If he moved | Linked clubs are a group in the dropdown |
| Player | Share uses the phone's share sheet, with copy as fallback | Copy link only |
| Compare | Pick any player by typing a name | Dropdown of the top 400 (plus the current two) |
| Watchlist | A page with a Remove button per player | "Watched only" filter in Rankings; unwatch from the player page |
| Activity | Its own page, with "Reset practice account" | Recent activity in Portfolio; reset in More |
| About | Separate Privacy and Terms pages; Contact section | One short draft paragraph on About; no contact |
| Accounts | Optional email-and-password account (`account.html`, header link "Sign in" or your email name, "Account" in More): without one the practice account stays in the browser; creating one keeps its credits and players; signing out starts a fresh practice account; signing back in returns to yours. Needs the market backend | **Done 5 Dec, same rules and messages:** `#account`, header link, "Account" in More. Since the app reads the site's `api.js`, accounts live on market-service; without the backend the page says accounts need it (as the site does) |
| Dividends | With the backend, market-service pays once a day (00:00 UTC) 0.35% of the fee pool over all shares held, weight 2^(rating ÷ 96), inactive players weigh nothing; the Simulate button is hidden and the empty state says payouts come at midnight UTC | Simulated payouts only (mock pool, weight 10^(rating ÷ 400)) |
| Dividends | ~~Inconsistency: the page explained the weight as 10^(rating ÷ 400), while the backend uses 2^(rating ÷ 96)~~ | **Settled 15 Dec on both:** the Lab's "How your slice is worked out" shows the market's own formula (2^(rating ÷ 96) from `dividends/pool`) when the backend is connected, and the simulated 10^(rating ÷ 400) only in the mock |
| Shell | Waitlist button in the header and in the More sheet | Waitlist in the footer only |
| Shell | Page changes keep visited pages alive and prefetch links | Instant in-app changes (no prefetch needed) |
| Publishing | Works with the guarded build: pre-rendered crawlable pages, runtime noindex for mock, production gate | Preview only (noindex), no build integration |
| Look | 3D stadium, particles, scroll tour | Dropped on purpose |

## Only in this app

| Area | Feature |
|---|---|
| This week | Only biggest risers and fallers, with a players or clubs dropdown (owner's request, 1 Dec). The deployed page still has the top ten, clubs that moved and the story hero |
| Player | The player and the share on one page (no separate trade page); on phones a side switch, a sticky trade bar and a bottom-sheet ticket |
| Player | Live price that rolls digit by digit with a blue or orange flash (simulated ticks) |
| Player | Waterfall chart of how the rating adds up; his season against his club's on one chart |
| Portfolio | One page, no tabs: holdings, open orders, dividends section and recent activity together |
| Rankings | "I hold" filter; leagues as rows that open their clubs, with a "By rating" column; Filters sheet on phones with Clear all and a result count |
| Shell | Back button on player, club and compare; Cmd/Ctrl+K search for players and clubs; the logo always returns home |
| Look | Grey, calm design (direction C); dark and light grey themes |

## Same feature, both

This week risers and fallers; rankings of players, clubs and leagues with name, league, club, position and
watched filters and the sorts (OpenElo, last match, season, age, price, rising, payout for the price); the
player's rating breakdown, season against club, what moved him, if he moved, neighbours, watch and compare;
club page (rating, season, results, who carries the team); compare (part by part, both seasons); buy by
amount, sell by shares, limit orders, fees and quote breakdown; portfolio totals, first-visit steps, next
payout with countdown and range, simulate payout, holdings with paid, price now, worth, gain, dividends so
far and next payout, open orders with cancel, the dividends explanation, pool figures, payout per player
with range bars, payouts received; How it works with the questions; theme; search; waitlist; mock labels.
