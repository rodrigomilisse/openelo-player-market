# What is done and what is left from the feedback notes

Every item in `feedback-notes.md` was built in both frontends where the code allows it.
The site (`frontend/web/site`) and the app (`frontend/app`) now live on one branch. This
file lists what could not be finished by editing code, and what to check.

**Checked in a browser (site only):** the This week page, the player page order and
titles, the crest on the player page, the portfolio controls, and the transfer chart drawn
through `lineChart` with a made-up Tottenham to Bayern move (one unbroken line, a vertical
step, both clubs named). Type-check, the app's tests and the guard tests (40 pass) also ran.
**Not looked at:** `frontend/app` in a browser, the phone layout, dark theme, and the
crests on the club and leagues pages. Look at those before relying on them.

## Left undone

### 4. Waitlist emails (confirmation now, announcement later)

No code can send mail without a service. What is needed:

- A mail service behind `waitlistUrl` in `site/config.js` (Buttondown, Resend or Postmark
  with a Supabase function, or Formspree plus a mailer). The form already posts
  `{ email, country, page }`.
- **Email 1, immediately:** a confirmation template, sent by the service on sign-up.
- **Email 2, at launch:** a broadcast to the saved addresses, filtered by country because
  the market opens per country. This needs the country stored with each address.
- The app's footer waitlist (browser only, `frontend/app`) needs the same endpoint.
- Add the service to `site/CONNECT.md` when chosen.

### B. Crests and league logos: placeholders only

Built: a `crest()` helper (site) and a `Crest` component (app) that draws the `crest` image
URL when the data has one and a tinted monogram otherwise. Used on the player page (club and
nation), the movers lists, the club page and the leagues page.

Left:

- **Rights.** Club crests and league logos are trademarks, as the player photo is. Decide the
  source (API-Football serves logo URLs) before any real image is shown.
- **Data.** Nothing exports a `crest` field yet. Add `crest` to clubs and leagues, and
  `nationCrest` on players, in `pipeline/export.py`.
- **National flags.** The data has nation names only, no ISO codes, so flags were not added.
  Add a country code to the export, then map it to a flag.
- **More places.** The rankings rows, compare and portfolio rows still show names only.

### 1. Club-transfer chart: checked only in code

Built in both charts (`lineChart` in `site.js`, `Chart.tsx`): a `moves` list draws one
unbroken line with a vertical step at the transfer date and names both clubs at the top.
`pipeline/export.py` now writes `moves` from changes of club in a player's series.

Left:

- The "Joined Bayern Munich" marker in the screenshot is not in any branch of this repo, so
  the old marker could not be edited. If it exists in a local build, remove it there.
- The fictional mock world has no transfers (`moves: []`), so the new code has not been seen
  on a page. Run the export on real data and open Kane to check it.

### 2. Descriptions: the 70% line was not found

Rewritten in `mock.js`, `pipeline/export.py`, `how.html` and the app's `About.tsx`.
Not found anywhere in the repo: the line "starts from 70% of the distance between his club
and the average club (1,600)" and the "OpenElo beta 0.2" label in the screenshot. They come
from a newer export than any branch here. Apply the same rule there: say what was counted,
leave constants and reasons to `how.html`.

## Choices made that you can change

- **A. Payout projection.** The button is gone. The portfolio shows the projection and three
  editable settings: credits in the pool, share of it paid each day, and a rating change for
  your players. The list covers the players you hold, ordered by next payout, with a search
  box and a sort menu. It does not list players you do not hold. Because nothing fakes a
  payout any more, "Payouts received" stays empty in the preview.
- **C. This week.** Risers and fallers come from the 250 highest rated players, cut in the
  data (`week()` in `mock.js`, `WEEK_POOL` in `export.py`). The top ten and clubs that moved
  are removed from the page, the app, and the pre-rendered page (`build/render.mjs`).
- **3 and 3b.** On the site, "How his rating adds up" now sits where "If he moved" was, and
  "If he moved" is at the bottom beside the rankings neighbours. The app already had
  "If he moved" low; its breakdown card was renamed the same way.
