# frontend

| Path | What it is |
|---|---|
| `web/site/` | The public site and its market preview: plain HTML and ES modules over a Three.js stadium, no build step. Reads rating-service and market-service through `api.js` when `config.js` points at them, otherwise `data/` or the mock world. See `web/site/README.md`. |
| `web/build/` | The guarded build that publishes the site. It never publishes mock data; see `web/build/README.md`. |
| `web/design/` | Design prototypes and references (not production code). |
| `app/` | The React app (direction C): the same features in fewer pages, reading the same `api.js`. See `app/README.md`. |

Read `CLAUDE.md` in this folder before any frontend work.
