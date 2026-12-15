# frontend

| Path | What it is |
|---|---|
| `web/site/` | The public OpenElo site and its play-money market preview: plain HTML pages and native ES modules, Three.js night stadium behind glass UI, no build step. Reads ratings from rating-service and the market from market-service when `config.js` sets them, otherwise `data/` or a fictional mock world. See `web/site/README.md` |
| `web/build/` | The guarded production build: it refuses to publish mock data. See `web/build/README.md` |
| `web/design/` | Design prototypes and the design language. References, not production code |
| `app/` | The React, TypeScript and Vite app (direction C): the same features in a calm, finance-grade interface, built to one self-contained HTML file. It uses the site's `api.js`. See `app/README.md` |

Read `CLAUDE.md` before changing either.
