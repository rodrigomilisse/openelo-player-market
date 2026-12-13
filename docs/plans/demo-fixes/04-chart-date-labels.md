# 04. Chart date labels run together

**Priority**: must. **Effort**: about 1.5 h. **Where**: `frontend/web/site/site.js`, function `lineChart` (axis labels, ~line 150).

## What was found

```js
const months = dates.map((d, i) => [i, asDate(d)]).filter(([, d], k, list) => k === 0 || d.getUTCMonth() !== list[k - 1][1].getUTCMonth());
```
This puts one label at every change of month. Kane's history has 246 points over 5 years and 3 months (2021-08 to 2026-11), so roughly
64 labels share about 700 px, with no year. The same function draws the price chart, so both are affected. It is a problem on every
player page with a long history, and worse on a phone.

## Fix

Replace the label rule with a pixel-aware one:
1. Compute label candidates at a **calendar step** chosen from the span: span ≤ 8 months → every month; ≤ 3 years → every quarter
   (Jan, Apr, Jul, Oct); longer → every January with the year ("2022") and, only if there is room, July.
2. Position by date, not by index: the x axis is by match index today, so uneven match counts shift the labels. Keep index
   positions (a design choice, the chart is "per match"), but pick the first index at or after each calendar tick.
3. **Minimum gap**: skip a label if its x is less than 44 px from the previous label (`width` is known inside `draw()`), and always
   keep the first; drop the last if it would collide with the one before.
4. Show the year on January labels and on the first label (`Aug 2021`, `Jan`, `Apr` ...), 2-digit year on narrow widths.
5. Mobile: below 480 px use only yearly labels.

## Verify
- Playwright or the screenshot script in `.claude/skills/immersive-web/scripts/screenshot.cjs` at 1280 px and 390 px wide on
  Kane (long history), a player with 5 matches (short), and the price chart on both.
- No two label bounding boxes overlap (assert in a quick DOM test: `getBBox()` of every `.axis text`).
- Short history (under 8 months) still shows month names.
