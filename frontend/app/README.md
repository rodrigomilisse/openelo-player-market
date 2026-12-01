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
| `src/lib/data.ts` | The only data access (mock today, the read API later) |
| `src/lib/format.ts` | Money in whole hundredths, integer formatting, real minus sign, UTC dates |
| `src/lib/wallet.ts` | Play-money wallet in `localStorage` |
| `src/components/` | Chart (scrub drives the headline figures), ticket with hold to confirm, order book, search palette (Cmd/Ctrl+K), phone sheet |

Not yet built (plan phases 2 to 5): router, Rankings, Portfolio, This week, TanStack Query, MSW,
OpenAPI types, shadcn/Base UI primitives. The nav items say so when pressed.
