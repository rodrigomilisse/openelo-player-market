# OpenElo app (direction C, "Two sides")

The calm, finance-grade OpenElo app. Direction C was chosen from the design rounds in `design/directions.html`:
every page sets the player's rating (warm grey) beside the share's price (cool grey), joined by what links them,
the daily payout his rating sets. Live figures roll when they change.

It has the features of the stadium site (branch `claude/one-app-navigation`), in fewer pages:

| Route | What it holds |
|---|---|
| `#week` | Biggest risers and fallers of the matchday; a dropdown switches between players and clubs. The highest rated live in Rankings |
| `#rankings` | Players, clubs or leagues; rank by OpenElo, last match, season, age, price, rising, payout for the price; filters by name, league, club, position, age; watched only; I hold; inactive players (with live ratings). The view is kept in the hash (`#rankings--sort-price--league-…`) so it can be linked; `#watching` and `#leagues` open it preset |
| `#player-<id>` | The player (rating, breakdown, season against his club, what moved him, if he moved, neighbours) and the share (live price, chart with new-share ceiling, buy or sell now or at my price, list unsold shares at my price, hold to confirm, your shares, order book, what you're paid on); Watch, Compare, Share |
| `#club-<id>` | Club rating and ranks, season, results, who carries the team |
| `#compare-<a>--<b>` | Two players part by part, both seasons |
| `#portfolio` | Net worth line with time ranges, your players (shares, paid, price now, worth, gain, dividends so far), payout and payouts received, open orders with cancel, recent activity; first-visit "How the market works" at the bottom |
| `#lab`, `#dividends` | What-if payouts: all-players and per-player rating sliders, the player lab (goals, assists, national minutes, club), a ghost player you don't hold, the pool, and how your slice is worked out (the market's own weight formula when the backend is connected). `#dividends` opens it too |
| `#account` | Optional email-and-password account on market-service: create one (keeps your practice credits and players), sign in, sign out (starts a fresh practice account); the real-money launch list. Without the market backend the page says accounts need it |
| `#about` | How it works, the market, questions, about, draft terms and privacy |

Shell: a Back button on player, club and compare pages; the logo always returns to This week; one navigation (This week, Rankings, Portfolio, Lab)
and a top-right menu (Account, How it works and about, Terms and privacy, Reset play credits when not signed in), Cmd/Ctrl+K search for players
and clubs, play balance, bottom tabs on phones. Dark only (the theme switch was removed); the real-money waitlist opens once as a popup on
Portfolio after the first player is bought, and lives on Account.

**Data.** It reads everything through the site's `../web/site/api.js` (aliased `@api`): with `config.js` pointing at
rating-service and market-service it shows real ratings and runs the play market on the server; otherwise it falls back
to the fictional world in `../web/site/mock.js` with the play wallet in `localStorage`. Every page labels mock data;
`index.html` is noindex. The preview is a private claude.ai artifact.

```bash
npm install
npm test          # money and number formatting
npm run build     # type-check, one self-contained dist/index.html, then dist/artifact/ for the preview link
```

## Design rules from the owner

These override anything else in this folder, the plan or a skill.

1. **No white backgrounds.** The page and its panels are grey in every theme. Only small elements
   (an input, the selected tab of a switch) may be a lighter grey. Pure white (`#FFF`) and near-white are out.
2. **"Like claude.ai" means its design philosophy, not its layout or palette.** OpenElo is a market,
   not a chat app: no chat sidebar, no message composer, no cream-and-clay palette, no Anthropic type.
   Take the thinking, not the look. The four parts that matter (1 December 2026):
   - **Content first, chrome last.** The player and his numbers are the page; navigation, borders and
     controls recede until needed.
   - **Calm, no noise.** No decoration, gradients or glow; motion only in answer to something happening.
   - **Few, obvious actions.** One clear primary action per view, plain labels, the next step evident.
   - **Warm, human tone.** Copy and type explain rather than shout; not a cold trading terminal.
3. **Numbers roll when they update.** A changed price spins digit by digit to its new value, with a
   brief blue (up) or orange (down) tint and arrow, the way betting apps show odds moving. It tells you
   what changed without words. Kept from the first preview; use it for every live figure.

| Path | What it is |
|---|---|
| `src/styles.css` | Tokens for dark (default) and light, the glass finish (`data-surface="glass"`) |
| `src/lib/data.ts` | The only data access: loads each route's data through `@api` before the page shows |
| `src/lib/format.ts` | Money in whole hundredths, integer formatting, real minus sign, UTC dates |
| `src/lib/store.ts` | The play account (market-service's, or the browser's without a backend) in whole hundredths |
| `src/lib/auth.ts` | Optional email sign-in, through `@api` |
| `src/components/` | Chart (scrub drives the headline figures), ticket with hold to confirm, order book, search palette (Cmd/Ctrl+K), phone sheet |

Not yet built: TanStack Query, MSW, OpenAPI types, shadcn/Base UI primitives (ADR `0019-web-frontend.md`).
