# Plan: a premium OpenElo frontend

Status: plan only, nothing built (29 November 2026).
Base: the one-app version on branch `claude/one-app-navigation` (tabs *This week*, *Rankings*,
*Portfolio*, *More*; dividends inside Portfolio; Rankings is the browser).
Goal, in the owner's words: polished, high end, premium, worthy of an app selling a financial
product. Professional look, feel, layout. Clean. Desktop and mobile.

Everything below is judged against that goal. Earlier decisions (ADRs, `frontend/CLAUDE.md`)
are kept where they serve it and changed where they don't. Each change says why.

---

## 1. What exists today

- **The site** (`frontend/web/site/`): plain HTML and ES modules, no build. A live Three.js night
  stadium with about 9,000 particles behind every page. Liquid-glass panels, Barlow Condensed in
  900 italic capitals, film grain, bloom. 15 pages. Data comes through `api.js` from a seeded
  fictional world (`mock.js`: 3 leagues, 36 clubs, 792 players). Market features (wallet, quotes,
  order book, limit orders, dividend pool) run on play money in the browser.
- **The design prototypes** (`frontend/web/design/`): 10 explorations. The owner picked the
  "pro trading terminal" direction and set consumer fintech and sports editorial aside (canvas:
  https://claude.ai/artifact/JdB17FXjVqRfpnFH8xV7cj).
- **The guarded build** (`frontend/web/build/`): pre-renders player, club and ranking pages for
  search engines, and makes it very hard to publish mock data. Untouched by this plan.
- **The backend** (`services/market-service`): sign-up, balances, bank deposit and withdraw,
  curve mint, redeem and quote, P2P place and cancel. The reads a product screen needs (catalogue,
  depth, open orders, price history) don't exist yet. The OpenAPI contract is proposed in
  ADR-0019, not built.

What works and is worth keeping: the information architecture of the one-app version, the data
contract in `site/README.md`, the mock world, the product copy (plain, from the reader's side),
and some interaction ideas (scrubbing a chart drives the headline numbers, hold to confirm).

What works against the goal:

| Today | Why it fights "premium financial product" |
|---|---|
| 3D stadium, particles, bloom, grain behind every page | Motion competes with numbers. A finance screen should feel still and certain. Expensive on phones (the phone build already had to switch most of it off). |
| Barlow Condensed 900 italic capitals | Reads as sports broadcast or betting. Condensed italic figures are harder to scan in tables. |
| Glass everywhere | Contrast of a number depends on what is behind it. See section 4. |
| Hand-written components in `site.js` (22 KB) | Every dialog, menu, combobox, sheet and tooltip is hand-built. Getting all of them to the accessibility and finish of a bank's app by hand is the slow path. |
| Trade on its own page, away from the player | One extra hop between "I like this player" and "back him". |

## 2. Recommendation in one paragraph

Build a new app in `frontend/app/` with React, TypeScript and Vite. Use shadcn/ui on Base UI as
a starting point, restyled into a design system of our own. Solid, layered surfaces carry the
content. Glass is limited to floating chrome: the header, the phone tab bar, sheets and the
search palette. No 3D scene. The motion is in the data: numbers that roll, charts that morph and
scrub, sheets that follow your finger. One typeface family (Inter) with tabular figures. A quiet
neutral ground, gold kept for the rating only, blue for up and orange for down. Player and trade
merge into one page with a sticky order ticket. First build one flagship screen in two finishes
(solid, and glass), desktop and phone, and pick one before building the rest.

---

## 3. Stack

| Need | Choice | Version (npm, 29 Nov 2026) | Why this, not the alternative |
|---|---|---|---|
| Language, UI | React + TypeScript | react 19.3.1, typescript 7.0.2 | Accessible primitives, typed data contract, the best ecosystem for a polished app. ADR-0019 already leans this way. Vanilla would mean hand-building every primitive again. |
| Build | Vite | 8.4.0, @vitejs/plugin-react 6.3.0 | Fast, no server needed. Bundling everything also gets around the CDN block in cloud sessions. |
| Routing | TanStack Router | 1.170.46 | Typed URL search params. Rankings keeps its whole state in the URL (`?by=clubs&sort=season&league=...`), and type-safe search params are exactly that problem. |
| Server state | TanStack Query | 5.108.4 | Caching, background refresh, invalidate after a trade (ADR-0019, decision 10). |
| Tables | TanStack Table + Virtual | 9.3.1, 3.14.29 | 792 players now, many thousands with real data. Sorting, column choice, virtualized rows. |
| Components | shadcn/ui on Base UI, restyled | shadcn 4.23.1, @base-ui/react 1.9.0 | Code is copied into the repo and owned, not a dependency. Base UI has been shadcn's default since July 2026; Radix stays supported. The shadcn MCP server is already in `.mcp.json`. **Restyle everything**: stock shadcn is recognisable and reads as a template. |
| Styling | Tailwind CSS v4 with CSS-variable tokens | 4.3.5 | Tokens in one CSS file, both themes from the same variables, no runtime cost. |
| Charts | visx (d3-scale, d3-shape) with our own chart components | @visx/* 4.0.0 | Our data is one point per match, not tick data. A custom SVG chart gives full control of the look (two lines per player, match markers, dashed new-share ceiling, scrubbing), stays sharp, and can be made accessible. **TradingView Lightweight Charts** (5.3.0) only if a candlestick or pro terminal view is added later; its licence requires a visible TradingView attribution. |
| Animated numbers | NumberFlow | @number-flow/react 0.6.2 | Prices and balances roll digit by digit, with tabular figures and correct locale formatting. A signature detail of premium finance apps. |
| Motion | Motion, plus CSS for small things | motion 14.14.0 | Layout transitions, shared elements (a row grows into the player page), gestures. CSS and the Web Animations API for presses and fades. Ruled by the Emil Kowalski motion skills (section 6). |
| Sheets, toasts, palette | Vaul, Sonner, cmdk | 1.1.2, 2.0.8, 1.1.1 | Phone trade sheet with drag to dismiss; trade confirmations; ⌘K search. All standard in shadcn. Vaul is barely maintained: if Base UI's own drawer covers drag to dismiss by build time, use that instead. |
| Icons | Lucide | 1.84.0 | Clean 1.5px stroke set, matches shadcn. One set only. |
| Type | Inter Variable, self-hosted | @fontsource-variable/inter 5.3.0 | See section 5. Self-hosted: no Google request, no layout shift. |
| Mocks | Mock Service Worker, backed by the existing `mock.js` world | msw 3.0.8 | Pages call real URLs (`GET /players/{id}` from the data contract). When an endpoint ships, delete its handler. No page changes (ADR-0019, decision 8). |
| API types | openapi-typescript | 7.13.0 | Once `market-service` publishes OpenAPI. Until then, hand-written types that mirror the data contract. |
| Tests | Vitest, Playwright, axe-core | vitest 5.1.2, Playwright (preinstalled) | Unit tests for money and formatting; a screenshot matrix; automated accessibility checks. |

**Rejected:** Next.js (needs a Node server; SSR gains little here), Storybook (a `/dev/components`
route inside the app does the same job, cheaper), a 3D library (no scene), a full chart suite
like Recharts (looks generic and fights a custom look), MUI or Chakra (their own look is hard to
remove).

**Search engines.** Ratings pages are public and should be indexable one day; the market never.
The new app starts as a client-side app that is **noindex everywhere**, carries the "mock data"
label, and is never deployed by an agent. The existing site and its guarded build keep doing the
SEO job. If the new app later replaces the public site, its public pages need pre-rendering
(TanStack Router or React Router can pre-render static routes) **behind the same gate as today**:
that is a separate decision for the owner, and nothing in `frontend/web/build/` is weakened to
get there.

---

## 4. Glass or not

**My recommendation: solid surfaces for content, glass only for floating chrome.** I'm convinced
on the content side and less sure on the chrome, so the plan builds both finishes on one screen
and you choose by looking (section 8, phase 1).

Why not glass everywhere:

1. **Glass needs something behind it.** Its whole effect is showing a blurred, moving scene
   through the panel. Take away the stadium and glass over a still, flat ground is a slightly
   grey panel that costs a blur. To make glass earn its place you'd have to add a background
   back (ambient light, gradients), which is the noise we're removing.
2. **A number's contrast must not depend on what's behind it.** On a financial screen, every
   price, balance and fee must read at 4.5:1 or better, every time. Through glass, contrast moves
   as the content behind it moves. Blur softens; it doesn't guarantee separation. This is the main
   criticism of Apple's Liquid Glass (Nielsen Norman Group, Axess Lab).
3. **Phones.** `backdrop-filter` over large areas is one of the more expensive things a phone
   browser does. The current site already had to turn panel blur off on phones.
4. **Trust and age.** Banks, brokers and serious money tools (Stripe, Mercury, Linear-style
   products) use solid, quiet surfaces. Heavy glass reads as consumer or crypto, and it will date
   with the 2025 Liquid Glass trend.

Where glass does work: on things that **float over scrolling content**. The header and phone tab
bar, with the list scrolling under them. A bottom sheet over the page. The ⌘K palette. There it
gives depth and context, and the text it carries is short, large and high contrast.

### Direction A: solid (recommended)

- Depth from **lightness**, not shadows, in dark mode: ground, then surface 1, 2, 3, each a few
  percent lighter, with a hairline border (white at 6 to 8%). Light mode: white surfaces on a
  cool off-white ground, a hairline border, one soft shadow for floating layers only.
- Glass only on: header, phone tab bar, sheets, palette, toasts. Fill at least 72% opaque, blur
  20px, saturation 1.4, a 1px highlight on the top edge.
- `prefers-reduced-transparency` turns all glass solid.

### Direction B: glass

- Content panels are glass too, so the ground needs life: one very slow, very faint ambient
  light (a large blurred radial in the brand blue and gold at 4 to 6%, CSS only, no WebGL),
  static under reduced motion.
- Guard rails so it stays legible: panel fill never under 72% opacity; numbers and tables sit in
  solid **wells** inside the glass; a contrast test in CI against the brightest point of the
  background; phones get solid content panels and keep glass for chrome only;
  `prefers-reduced-transparency` makes everything solid.
- Cost over A: the ambient background, the wells, the extra contrast test, and a performance
  check on a mid-range phone.

Both share all components: the finish is a token set (`data-surface="solid" | "glass"` on
`<html>`), so building B is mostly CSS, not a second app.

---

## 5. Design system (Direction A values; B changes surfaces only)

**Type.** Inter Variable for everything: UI, headings and numbers.
- Tabular figures everywhere (`font-variant-numeric: tabular-nums`), plus Inter's alternate
  digits for clean money figures (`cv01`, `cv11`, `ss01`; check each in screenshots).
- Headings upright, semibold, tight tracking (−0.02em at large sizes), sentence case. No italic
  capitals.
- Scale: 12, 13, 14, 16, 20, 24, 32, 48, 64 px. Body 15 or 16, tables 14, captions 12 or 13.
- The hero number of a page (a price, a balance, a rating) is the largest thing on the screen,
  set at 48 to 64 in medium weight. That's the "premium" moment, not a headline.
- Alternative to try in phase 1: Geist + Geist Mono. My pick is Inter: better tabular figures,
  wider language coverage, more neutral.

**Colour.** Each colour means one thing, and every colour has a value for both themes.

| Token | Dark | Light | Meaning |
|---|---|---|---|
| `ground` | `#080B10` | `#F5F6F8` | Page |
| `surface-1/2/3` | `#0E1218` `#141A22` `#1B222C` | `#FFFFFF` `#FAFBFC` `#F1F3F6` | Panels, raised panels, hover and inputs |
| `hairline` | white 7% | ink 8% | Borders, rules |
| `ink` / `muted` / `faint` | `#E9EEF4` `#8D99A8` `#5E6978` | `#0D1420` `#566170` `#8A94A2` | Text levels |
| `rating` | `#E9C46A` | `#8A6400` | OpenElo, and only OpenElo |
| `up` | `#4E9CFF` | `#1A5FC4` | Rising |
| `down` | `#FF8F45` | `#B4500A` | Falling. Dashed: the new-share price ceiling |
| `primary` | `#F4F6F9` on `#0B0E13` text | `#0D1420` on white text | Main action buttons: neutral, highest contrast |

- **Blue up, orange down, never green and red** stays: it's colour-blind safe and it's a reason
  to trust the product. Every change also carries a sign (+ or −) and, in lists, a small arrow,
  so colour is never the only signal.
- **Primary buttons are neutral**, not gold. Gold stays the rating's alone, so the most
  important number on a player is never confused with a button.
- The ground moves from navy `#060B14` to a cooler near-neutral ink. Navy behind numbers tints
  every grey blue. Check both side by side in phase 1.
- Contrast: all text 4.5:1 or better in both themes; checked by a script, not by eye.

**Shape and space.** 4px grid. Radius 8 for controls, 12 for panels, full round only for
avatars and toggles (no pill buttons). Content width 1280 max, 24px gutters on desktop, 16 on a
phone. One shadow, for floating layers.

**Motion tokens** (from the Emil Kowalski skills): `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)`,
durations 120ms (press, hover), 200ms (popover, tab), 300ms (sheet, page), springs for drag.
Nothing that happens tens of times a day animates for longer than 200ms. Reduced motion: no
movement, instant changes, opacity only where needed.

**Components to build, restyled from shadcn:** button, icon button, input, amount input (integer
money), segmented control, tabs with a sliding indicator, select, combobox, checkbox, switch,
slider, dialog, sheet, popover, tooltip, menu, toast, command palette, table (sortable,
virtualized), badge, skeleton, empty state. Our own: price, change (signed, coloured, arrow),
rating, sparkline, line chart (two series, scrubbable, match markers, ceiling), depth bar, order
ticket, hold-to-confirm button, player avatar/photo slot.

---

## 6. Layout, navigation and screens

**Desktop (1024 and up).** A slim top bar: logo, primary nav (This week, Rankings, Portfolio),
search (⌘K), theme, balance and account. Content on a 12-column grid. On the player page, a
**right rail** holds the order ticket, sticky while the page scrolls. Glass only on the top bar.

**Phone (up to 767).** Bottom tab bar (This week, Rankings, Portfolio, More), search at the top.
On a player page, a sticky bar at the bottom with the price and a *Trade* button that opens the
ticket as a bottom sheet (drag to dismiss). Rows instead of tables. Tablet (768 to 1023) uses the
phone structure with two columns where they fit.

**Changes to the one-app structure, and why:**
1. **Player and Trade become one page.** The rating story and the market sit together, with the
   ticket in the right rail (desktop) or a sheet (phone). Fewer hops from interest to action.
   `trade.html?id=` maps to the player page with the ticket open.
2. **Activity folds into Portfolio** as a tab next to Holdings, Dividends and Orders: it's the
   history of the same money.
3. **Search becomes a command palette** (⌘K on desktop, a full-screen search on a phone) that
   finds players, clubs and actions ("Buy Mendonça", "Show my dividends").
4. Tabs stay as chosen: *This week*, *Rankings*, *Portfolio*, *More*.

**Screens, by priority:**

| Priority | Screen | Heart of it |
|---|---|---|
| 1 | Player (with trade) | Price and rating as hero numbers; one chart, price and rating, scrubbable, match markers; "what you're paid on"; ticket with quote breakdown (fans selling, then new shares, fees, average price) and hold to confirm; order book as depth bars |
| 1 | Portfolio | Total value (rolling number), today's change, next payout with countdown; holdings table; Dividends, Orders, Activity tabs |
| 2 | Rankings | The browser: players, clubs or leagues; sort by rating, form, price, payout; filters in the URL; virtualized table, rows on a phone |
| 2 | This week | The matchday: top story, risers and fallers, top ten, clubs that moved |
| 3 | Club, Compare, Leagues, Watchlist (a Rankings filter), How it works | |
| 3 | First-run: how the market works, play-money wallet, empty states, errors | Every empty and error state written and designed |
| 4 | About, Terms, Privacy, 404 | |

**Rules carried over unchanged** (they're about trust, which is the goal): label mock and
simulated data on the page; say in the product that a nominal price is not a claim on a real
transfer; money in integer minor units with integer formatting; `en-GB` number format, real minus
sign, dates in UTC; plain sentence-case copy.

---

## 7. Tools and skills

**Available in this environment and used:**

| Tool | Use |
|---|---|
| `frontend-design` skill (Anthropic) | Direction and token plan, review against the brief, screenshot critique |
| Emil Kowalski motion skills: `animate`, `review-animations`, `improve-animations`, `choreograph`, `emil-design-eng` (MIT) | Every animation decision. They're on branch `claude/compassionate-fermat-l3l09x`; bring them onto this work first. |
| `dataviz` skill | Before each chart; its method, our colour tokens |
| shadcn MCP server (`.mcp.json`, tools available here) | Search, view and add components and their dependencies |
| Playwright (preinstalled) and the Playwright MCP | Screenshot matrix, click-through tests |
| `run`, `code-review`, `simplify`, `security-review` skills | Launch and check; review before handing back |
| `artifact-design` | Only for throwaway previews to show you on claude.ai |
| Node 22, npm registry | Install everything above (all reachable from here) |

**Online, worth adding:**
- **Vercel's `web-design-guidelines` skill** (`vercel-labs/agent-skills`): audits UI code
  against Vercel's Web Interface Guidelines (focus, forms, motion, accessibility, layout). Third-party
  code: read its SKILL.md before installing. Note that it fetches its rules live from GitHub.
- **axe-core with Playwright** (`@axe-core/playwright`): automated accessibility checks per page.
- **Figma MCP**: only if you start designing in Figma (Dev Mode MCP needs a paid plan). Not needed
  for this plan.

**Not used:** `immersive-web` skill (it's the playbook for the 3D-and-glass look we're leaving;
its quality floor and screenshot habit carry over), Three.js, Lenis, GSAP.

**One permission to sort out.** In this cloud session the auto-mode classifier blocked starting
a local web server (`python3 -m http.server`). For the screenshots in this plan I served files
to Playwright directly from disk instead. For the build it'd be much easier to run `vite dev` or
`vite preview`; allow that, or I'll keep shooting a built `dist/` through Playwright.

---

## 8. Phases

Each phase ends with screenshots at 1440×900 and 390×844, both themes and reduced motion, a
self-critique against this plan, and something you can look at.

**Phase 0: foundations.**
`frontend/app/` with Vite, React, TypeScript, Tailwind, Router, Query, MSW wired to the mock
world, noindex and mock labels, money and number formatting with tests, theme switch (follows
the system, remembered), tokens for both themes and both finishes, a `/dev/components` page.
Exit: tests pass; a blank shell renders on desktop and phone in both themes.

**Phase 1: the flagship, two finishes.**
The player page with its trade ticket, desktop and phone, in Direction A and Direction B side by
side (`?surface=solid` / `?surface=glass`), plus the Inter vs Geist check. Real interactions:
scrubbing the chart, the quote breakdown, hold to confirm, the phone sheet.
Exit: you pick the finish and the type. The loser is removed in its own commit, and the decision
goes in the README.

**Phase 2: the core.**
Portfolio (holdings, dividends, orders, activity), Rankings (the browser), This week,
the shell (top bar, tab bar, More, ⌘K).
Exit: a complete loop works on play money: find a player, buy, see it in Portfolio, see the
projected payout, sell.

**Phase 3: the rest and the finish.**
Club, Compare, Leagues, How it works, first run, empty and error states, legal pages.
Then a polish pass: the motion audit (`improve-animations`), copy, spacing, every state of every
component.

**Phase 4: hardening.**
axe-core on every page with no serious issues; keyboard-only run through the trade loop;
contrast script in both themes and finishes; performance budget (initial JavaScript under about
200 KB compressed; Lighthouse performance 90+ on a phone profile); `code-review`, `simplify`,
`security-review`.

**Phase 5 (when the backend is ready): real data.**
OpenAPI types, handlers deleted one by one as endpoints ship, `Idempotency-Key` on every write,
a Vite proxy to `market-service`.

Roughly: phase 0 and 1 are one to two working sessions each, phase 2 two to three, phase 3 two,
phase 4 one. The big unknown is how many rounds phase 1 takes to land the look.

---

## 9. Risks and open points

- **Replacing the public site** needs pre-rendering for search engines behind the existing
  gate. Out of scope until you decide it.
- **Player photos**: image rights are still open. The design uses a neutral placeholder slot
  (initials or a club-colour monogram) that a licensed photo can drop into later.
- **Lightweight Charts**, if added later, must show TradingView attribution.
- **Shadcn sameness**: the components must be restyled, not used as shipped. Phase 1 review
  checks for anything that looks stock.
- **Mock world drift**: MSW handlers reuse `frontend/web/site/mock.js` so both frontends show the
  same fictional world. If the old site goes away, the generator moves with the new app.

## Sources

- Nielsen Norman Group on Liquid Glass: https://nngroup.com/articles/liquid-glass
- Axess Lab, glassmorphism and accessibility: https://axesslab.com/?p=5111
- Infinum on iOS 26 Liquid Glass accessibility: https://infinum.com/blog/apples-ios-26-liquid-glass-sleek-shiny-and-questionably-accessible/
- shadcn/ui, Base UI as default (July 2026): https://ui.shadcn.com/docs/changelog/2026-07-base-ui-default
- shadcn/ui, Tailwind v4: https://ui.shadcn.com/docs/tailwind-v4
- TanStack chart library comparison: https://tanstack.com/charts/latest/docs/comparison
- Lightweight Charts licence and attribution: https://www.npmjs.com/package/lightweight-charts
- Vercel web-design-guidelines skill: https://skills.sh/vercel-labs/agent-skills/web-design-guidelines
- Lollypop, trading app design (2026): https://lollypop.design/blog/2026/june/trading-app-design/
