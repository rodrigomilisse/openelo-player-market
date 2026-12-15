# Public site

The public OpenElo site: player and club ratings, how they are made, and how they moved.
The play-money market preview (trade, portfolio, lab) is on the same pages; its design prototypes are in `../design/`. The site borrows their
night-stadium language, and `../design/stadium.js` for the player page's 3D scene.

```sh
cd frontend/web
python3 -m http.server 8000   # then open http://localhost:8000/site/
```

## Pages

| Page | What it shows |
|---|---|
| `index.html` | This week: the matchday's headline mover, biggest risers and fallers, the top ten, clubs that moved |
| `rankings.html` | How you browse. Rank **players, clubs or leagues** (text tabs), by OpenElo, last match, season or age, and for players by price, price rising this week or payout for the price (simulated prices; the columns follow the choice). Filter by name, league, club, position, age, or watched only, and tick *Inactive players* to include players with no match in the last 365 days (off by default: `GET /players?inactive=true`, fetched only when ticked; greyed out and unranked). The view is in the URL (`?by=clubs&sort=week&league=`) |
| `player.html?id=` | The rating as an equation (club + selection + goals and assists + national team − absence), his season against his club's (3D behind the hero, 2D chart), **if he moved** (swap in any club's rating, choose how often he'd play), **market price** (simulated preview), matches, the parts explained, ranking neighbours |
| `club.html?id=` | Club rating and ranks, **who carries the team** (each player's gap above or below the club), the club's season, results |
| `compare.html?a=&b=` | Two players side by side: verdict, part by part, both seasons on one chart |
| `leagues.html` | Leagues by average club rating; each league's clubs by rating against their table position |
| `how.html` | The formula in plain steps, a worked example, how to check it, questions |
| `portfolio.html` | Your net worth over time, your assets, the payout you are in line for and its annualized yield, payouts received, recent activity. Play money |
| `lab.html` | Try changes to the pool or to ratings and see what they would do to your payout: all your players, one player, a player you do not hold ("if you bought a player"), the pool, and how your slice is worked out. Play money |
| `trade.html?id=` | Buy and sell one player: order book, quote, order form. Reached from his player page or your portfolio |
| `watchlist.html`, `activity.html` | Players you watch; your trades and payouts. In the More menu |
| `account.html`, `admin.html` | Optional email-and-password account (market backend only); the owner's view of accounts (needs the admin token). The real-money launch list is filled in from the React app only and read with `GET /admin/waitlist` on market-service and the same token; the site has no page for it |
| `dividends.html`, `market.html` | Redirects to the Lab and to Rankings, for old links |

## Navigation

One app, one navigation (no Explore/Market mode). Three places and a More menu: **This week**, **Rankings**,
**Portfolio**, and More (Leagues, Compare, Watchlist, Activity, How it works, About, Privacy, Terms). On a phone
they are the bottom tab bar; on a desktop the same links sit in the header, with More as a dropdown. Search is
always in the header. `tabOf()` in `router.js` says which tab a page belongs to (a player or club page lights
Rankings, a trade screen lights Portfolio). Pages about the reader's money set `<body class="quiet">` (dimmed
directors'-box scene, upright headings, no waitlist button in the header); it is a setting of the page, not a
global mode. `textTabs()` in `site.js` is the shared text-tab control with a sliding underline.

Every page shares `site.js` (header with search, mock-data note, waitlist footer, formatters,
the line chart) and `site.css` (tokens and components).

## Data: the backend, with the mock for previews

`api.js` is the only data access. It reads, in this order:

1. **The backend**, when `config.js` sets `ratingsApi` (rating-service: every rating, ranking,
   club, league, the week, search) and `marketApi` (market-service: the practice account,
   positions, orders, activity, watchlist, the book, quotes and trades). Endpoints:
   `services/rating-service/README.md` and `docs/adr/0021-market-service-roadmap-and-short-selling.md`.
2. A `data/` folder written by the guarded build (static pages for search engines; see `../build/README.md`).
3. `mock.js`: a seeded, fictional world (3 leagues, 36 clubs, 792 players, one simulated season),
   following the real formula's structure. Every page then says the data is mock.

The banner says which: **mock data**, **research preview** (rating-service serving the research
data set: `source: "research"`, never indexable) or **beta** (`source: "real"`). Only `"real"`
lifts the noindex guard, and only through the production build.

With `marketApi`, the practice account lives on the test market: the browser remembers only its
id (`localStorage` `openelo-play-user`) until sign-in exists (`docs/adr/0022-authentication.md`).
A buy takes fans' offers below the new-share price, then mints; a sale hits bids above the
redeem price, then redeems. A player is listed on his first buy (play money only).
Dividends are still projected in the browser until dividend-service exists (`docs/adr/0020-dividend-service.md`).

Still mock or local even with real ratings, and labelled as such:
- **Market price** is simulated: the market does not exist yet.
- **Leagues**: comparing leagues needs European-competition results in the database.
- **Waitlist** confirms in the browser only, until a waitlist endpoint exists.
- **If he moved** is a projection: the new club's rating replaces his club's; selection is
  his current bonus, or a typical rotation (−110) or bench (−230) bonus.

## Data contract (the future read API)

`getPlayer(id)`, `GET /players/{id}`:

| Field | Meaning |
|---|---|
| `id`, `name`, `shortName`, `position`, `age`, `nation` | identity |
| `club` | `{ id, name, rating, league: { id, name } }`, the club's rating at `asOf` |
| `rating`, `asOf`, `formula` | the published rating, its date, the rating version |
| `rank` | `{ world, worldOf, position, positionOf, club, clubOf }` |
| `active` | `false` when he has no squad listing in the last 365 days: unranked (every rank is 0), earns no dividend, shown greyed out. Absent means active |
| `change` | `{ lastMatch, season }` in rating points |
| `parts` | `[{ key, value, label, explain }]`, keys `club`, `selection`, `goals`, `national`, `absence`; values sum to `rating` |
| `history` | `[{ date, rating, clubRating }]`, one per club match |
| `matches` | `[{ date, opponent, home, goalsFor, goalsAgainst, listed, started, minutes, goals, assists, note?, change, rating, clubRating }]` |
| `moments` | `[{ date, kind, text }]`, pinned on the chart |
| `moves` | `[{ date, from, to }]`, club changes (`date` is the first matchday for the new club). The season chart steps up or down at that date and names both clubs |
| `neighbours` | `[{ rank, id, name, club, rating }]` around him in the world ranking |
| `rumours` | club ids he is linked with (prefills "if he moved") |
| `price` | `[{ date, price }]`, market price per share; simulated until the market exists |

`getClub(id)`: `{ id, name, rating, league, rank: { world, worldOf, league, leagueOf, table, points }, change, history: [{ date, rating }], matches: [{ date, opponent, opponentId, home, goalsFor, goalsAgainst, change, rating }], squad: [{ id, name, position, age, rating, gap, parts, starts, lastMatch }] }`

`getRankings()`: `{ asOf, players: [{ rank, id, name, club, clubId, league, leagueId, position, age, nation, rating, week, season }] }`

`getClubs()`: `[{ id, name, rating, league, rank, week, points }]`, best first.

`getLeagues()`: `{ asOf, leagues: [{ id, name, country, rating, clubs: [{ id, name, rating, week, table, points, gd }] }] }`

`getWeek()`: `{ asOf, matchday, risers, fallers, story: { playerId, title, text } }`

`search(query)`: `[{ kind: 'player' | 'club', id, name, detail, rating }]`

The parts map onto the player model (`research/player_v2.py`, `Player.published`): team
rating after his last match, minutes bonus, national-team points, goal and assist points,
minus the absence discount. `pipeline/rate.py` (development branch) stores the total today;
exporting the parts and these shapes is the next step there.

## The living scene (`scene.js`)

Behind every page: the night stadium and about 9,000 particles (4,500 on phones).

- **Formations.** Each page passes three shapes (its data) and scroll keyframes; the
  particles morph between them, staggered, swirling while they travel. Keyframes can be a
  scroll fraction or a selector (`'#stage-rating'`: when that element is centred on screen),
  and can set `shift` (0 centres the scene; the default keeps it right of hero text).
- **Stages.** Near-empty `.stage` sections give a formation room to play in the open, with
  one caption line: the player's rating, the club's squad columns, compare's ratings and
  seasons, the matchday's biggest climb.
- **Physics.** Each particle is sprung to its place in the shape. A pointer swipe kicks the
  particles near its path (along the swipe and outward); they drift back over a few seconds.
- **Page changes.** Every page has a spot in the stadium (`STATIONS`). Changing page flies the
  camera from where it is to the new page's spot; the particles stream into the new shapes.
  There is no scroll-to-the-next-page gesture: pages end where they end.
- **Liquid glass.** Panels, the header and controls: a refraction filter (Chromium; a plain
  blur elsewhere), a bright edge, and a highlight that follows the pointer.
- Bloom on larger screens; reduced motion gets still frames and no automatic flights.
