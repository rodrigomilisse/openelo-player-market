# Club crests

Crests are intended for every club; the two-letter badge is only the placeholder for a club with no image.

Where it stands: 46 of the top 250 clubs have a crest (TheSportsDB test key, which rate-limits hard). Files live in
`s3://openelo-player-market-ui-c38160/crests/<club-id>.png` with `crests/crests.json` mapping club name to file.
`site.js` (`crest()`) and the app (`lib/crests.ts`, `Crest`) read that map; a club missing from it shows initials.

Left to do:
- The other ~700 clubs, and leagues and national teams, have no crest. Needs a proper source (a paid sports-data feed,
  Wikimedia Commons SVGs, or files supplied by the owner) and a licence check: crests are trademarks.
- Matching is by club name, first search hit, so a few may be wrong clubs. Spot-check before launch.
- Better long-term: put a `crest` URL on each club in rating-service so no name matching is needed.

Update: top 25 clubs have crests except RB Leipzig (no file found). Leagues with a logo: Premier League, Bundesliga, Laliga, Serie A, Ligue 1, Super Lig, Eredivisie, Scottish Premiership (missing: Premier Liga RU, Jupiler Pro League, Liga Portugal). Wikipedia-hosted logos are non-free: licence check before launch.
