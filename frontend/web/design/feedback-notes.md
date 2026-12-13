# Design feedback notes

Running list of feedback from the owner. These are notes only: nothing here has been
implemented yet. Add items as they come in; implement only when asked.

## Player page: "His season against his club's" chart (Kane example)

### 1. Club-transfer jump is cut off and unlabelled

Seen on Kane, Tottenham to Bayern Munich (2023).

- **Problem:** at the transfer the club line (silver) jumps, but the jump looks cut off.
  Also only the new club is named ("Joined Bayern Munich"), and the old club is not.
- **Wanted:** the club line should rise in a **sharp, near-vertical line** at the transfer
  date, but stay **one continuous line**. No gap, no break between the old and new segment.
- **Labels:** name **both** clubs at the top of the chart, one on each side of the transfer
  marker: **Tottenham** (left) and **Bayern Munich** (right).
- **Scope:** applies to any player who changes club inside the chart window, not only Kane.

## Player page: "Anyone can check this number" breakdown

### 2. Descriptions leak design decisions instead of describing the calculation

- **Problem:** the part descriptions explain *why the formula was built that way*
  (ADR speech) instead of *what was counted*. Examples from the Kane page:
  - "5 scoreless matches are added so a few lucky minutes can't carry it" (a smoothing
    constant and its rationale)
  - "not being picked never takes any away" (a design guarantee)
  - "starts from 70% of the distance between his club and the average club (1,600)" (a tuning
    parameter)
- **Wanted:** each line just describes what the number is made of ("41 goals and assists in
  his last 50 matches, 0.99 per 90"). Anyone who wants the exact formula, constants and
  reasons goes to the formula page (`how.html`). The player page stays descriptive.
- **Scope:** audit the whole project for the same pattern and rewrite the descriptions.

Audit findings so far (read-only, nothing changed). Same wording appears in three places,
so a fix must touch all of them:

| Where | Lines with leaked rationale |
|---|---|
| `frontend/web/site/mock.js` (~207 to 218, `explain`) | goals ("5 scoreless matches added so a few lucky minutes can't carry it"), national ("never takes any away", "never costs points; selection only adds"), club ("Every player starts from his team: OpenElo rates teams from results, then adjusts"), absence ("recovered as he plays again") |
| `pipeline/export.py` (~159 to 168, `explain`) | same strings as above: this is what the real site will show, so it must be fixed here too |
| `frontend/web/site/how.html` (~61 to 63) | same "5 scoreless matches" and "never takes any away" wording. The formula page may keep the constants but should state them as facts, not as justifications |

Not yet audited: the 70% / 1,600 club-start line (built somewhere in the player page or
export), other pages (`compare.html`, `trade.html`, `dividends.html`, `index.html`) and
tooltips in `site.js` / `market-ui.js`. The earlier grep for rationale phrases
("never", "so a few", "can't carry") found nothing in those, but they were not read line by line.

## Player page: section order

### 3. "If he moved" card should sit lower

- **Wanted:** on the player page, move the "If he moved" card (`player.html`,
  `#transfer-title`) further down the page, "like it is in the new page".
- **Target:** "the new page" is the alternative app, `frontend/app` on branch
  `claude/awesome-dirac-3plf68` (`src/pages/Player.tsx`, route `#player-<id>`). There the
  player column runs: The player (rating), Where it comes from, His season, What moved him,
  **If he moved**, Around him (neighbours). So "If he moved" comes after "What moved him"
  and just before the rankings neighbours.
- **Current site order** (`frontend/web/site/player.html`, same on every branch): hero,
  rating stage, season chart, **If he moved**, market price, What moved him, Anyone can check
  this number, rankings neighbours. Move the card to after "What moved him" (or after
  "Anyone can check this number", just before the neighbours, if that is what you want).

## Waitlist

### 4. Two emails: confirmation now, announcement later

- **Wanted:** when someone joins the waitlist, send a **confirmation email immediately**
  saying they are on the list. Send a **second email when the time comes** (when the market
  opens in their country).
- **Where it stands:** the form (`site.js`, footer `#waitlist`) only posts `{ email, country,
  page }` to `waitlistUrl` in `config.js`, which is empty today (`CONNECT.md` item 2). No
  email is sent by the site.
- **Implication to settle later:** the second email needs the country saved with the
  address, because the market opens per country. Both emails need a sender service behind
  the endpoint (Buttondown, Formspree plus a mailer, or a Supabase function). Add the
  requirement to `CONNECT.md` and `FEATURES.md` when it is built.

## Portfolio page (market)

### A. "Simulate the next payout" should be a live projection, not a button

- **Today:** `portfolio.html` (line ~73) and `frontend/app/src/pages/Portfolio.tsx`
  (line ~56) have a "Simulate the next payout" button that pays out play money once. The
  dividends page also tells people to go press it.
- **Wanted:** no button. The projection of the next payout is **always shown** on the
  portfolio page, and the reader can **edit its parameters** (for example the pool size or
  match results) to see how the payout changes.
- **Asset list:** show the player's holdings as a **list ordered by the payout each gives
  you**, with filters and sort options like the Rankings page (reorder by any column).
- **Effect:** changing the parameters changes the projected payout, per asset and in total.
- **Open questions:**
  - Which parameters are editable.
  - Whether the list covers only shares you hold, or every player with "what it would pay
    if I bought".
  - What replaces the empty-state text "Use Simulate the next payout above" (portfolio and
    dividends pages).

## Site-wide

### B. Add club, national-team and league crests

- **Wanted:** show the crest next to club names, the flag or crest next to national
  teams, and the league logo next to league names, wherever they appear (player hero,
  season chart labels, rankings, leagues page, club pages, compare, portfolio).
- **Where it stands:** nothing in the site, the data contract (`site/README.md`) or
  `pipeline/export.py` carries a crest or logo today; clubs, nations and leagues are names only.
- **To settle before building:**
  - **Source and rights.** Like the player photo (an open rights question in
    `frontend/CLAUDE.md`), club crests and league logos are trademarks. The API-Football feed the pipeline
    uses serves logo URLs, but using them on a public site needs a rights decision. National
    flags are free to use.
  - **Data contract.** Add a `crest` field to clubs, nations and leagues in the export and the mock
    world (the mock world is fictional, so it needs placeholder crests).
  - **Style.** Small, single-tone or tinted in the page colour, so it fits the night
    stadium look rather than a row of full-colour badges.

## This week page

### C. Risers and fallers: top 250 players only; drop the top ten and clubs

- **Wanted:**
  - "Biggest risers" and "Biggest fallers" consider **only the top 250 rated players**, so
    the lists are not filled by little-known players with big swings.
  - The page has **no "The top ten"** section and **no "Clubs that moved"** section. The
    full rankings and leagues stay reachable from the main navigation.
- **Where it is today:**
  - Site: `frontend/web/site/index.html` has Biggest risers, Biggest fallers, **The top
    ten** (line ~62) and **Clubs that moved** (line ~66), fed by `getWeek()` (`w.top`,
    `w.clubs`).
  - Alternative app (`frontend/app`, `Browse.tsx`, `Week()`): risers and fallers with a
    Players / Clubs dropdown. The dropdown that switches to clubs should go too, for the same reason,
    and so should the "highest rated are in Rankings" pointer if it only existed to make up
    for the missing top ten.
- **Where to cut:** the top-250 filter belongs in the data (`week.json`, built in
  `pipeline/export.py` and in the mock's `week()`), not in the page, so the page stays a
  plain list. The cut should be by rating rank at the time of the export.

### 3b. Refinement of item 3: swap with the breakdown card, and rename it

- **Wanted:** "If he moved" **swaps places** with the "Anyone can check this number" card
  (this replaces the earlier idea of putting "If he moved" after "What moved him"). So the
  breakdown card moves up to where "If he moved" is now, and "If he moved" goes to where the
  breakdown card is now.
- **Resulting order on the site** (`player.html`): hero, rating stage, season chart,
  **breakdown card**, market price, What moved him, **If he moved**, rankings neighbours.
- **Rename the breakdown card.** "Anyone can check this number" is dropped as the title. It
  should say what the card is, in friendlier words than "his components". Options:
  - **How his rating adds up** (recommended: says it is a sum, matches the club + parts layout)
  - Where his rating comes from (what `frontend/app` already uses: "Where it comes from")
  - What his rating is made of
- **Keep the trust claim.** The "anyone can check" promise (public formula and code, link to
  How it works) stays in the card's intro paragraph, just not in the title.
