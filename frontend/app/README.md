# OpenElo app (premium direction, preview)

The calmer, finance-grade frontend from `../PREMIUM-PLAN.md`. Today it has one screen: the player
page with its trade ticket, desktop and phone, in the solid finish (recommended) with a glass
finish behind a preview switch.

**Mock only.** It reads the fictional world in `../web/site/mock.js` and trades play credits kept
in the browser. Every page says so, and `index.html` is `noindex, nofollow`. It is not deployed;
the preview is a private claude.ai artifact.

```bash
npm install
npm test          # money and number formatting
npm run build     # type-check, build one self-contained dist/index.html, then dist/artifact/ for the preview link
```

Open `dist/index.html` directly in a browser to try it.

| Path | What it is |
|---|---|
| `src/styles.css` | Tokens for dark (default) and light, the glass finish (`data-surface="glass"`) |
| `src/lib/data.ts` | The only data access (mock today, the read API later) |
| `src/lib/format.ts` | Money in whole hundredths, integer formatting, real minus sign, UTC dates |
| `src/lib/wallet.ts` | Play-money wallet in `localStorage` |
| `src/components/` | Chart (scrub drives the headline figures), ticket with hold to confirm, order book, search palette (Cmd/Ctrl+K), phone sheet |

Not yet built (plan phases 2 to 5): router, Rankings, Portfolio, This week, TanStack Query, MSW,
OpenAPI types, shadcn/Base UI primitives. The nav items say so when pressed.
