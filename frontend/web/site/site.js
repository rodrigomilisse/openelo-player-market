// Shared shell for every page: header with search, mock-data note, waitlist footer, formatters, chart.
import { search, isMock, dataSource, marketBackend, getAuth } from './api.js';
import { install, tabOf } from './router.js';
import { CONFIG } from './config.js';

export const number = new Intl.NumberFormat('en-GB');
export const signed = (v) => (v > 0 ? `+${number.format(v)}` : v < 0 ? `−${number.format(-v)}` : '0');
/* Market value (ADR-0023): whole numbers on a transfer-fee scale, short: 2.5M, 210M, 1.2B. */
const compact = new Intl.NumberFormat('en-GB', { notation: 'compact', maximumFractionDigits: 1 });
export const marketValue = (v) => (v == null ? '–' : compact.format(v));
export const direction = (v) => (v > 0 ? 'up' : v < 0 ? 'down' : 'flat');
export const asDate = (iso) => new Date(`${iso}T12:00:00Z`);
export const shortDate = (iso) => asDate(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
export const longDate = (iso) => asDate(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
// The build writes a page per player and club (player-<id>.html) and sets CONFIG.staticPages; otherwise the query form.
export const playerUrl = (id) => (CONFIG.staticPages ? `player-${encodeURIComponent(id)}.html` : `player.html?id=${encodeURIComponent(id)}`);
export const clubUrl = (id) => (CONFIG.staticPages ? `club-${encodeURIComponent(id)}.html` : `club.html?id=${encodeURIComponent(id)}`);
export const escape = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const field = (name, root = document) => root.querySelector(`[data-field="${name}"]`);
export const param = (name) => new URLSearchParams(location.search).get(name);

// One navigation for the whole app: three places and a More menu (header on a desktop, tab bar on a phone). Everything else is a
// screen reached from them. Pages about the reader's money set `class="quiet"` on <body> (see site.css); there is no global mode.
const NAV = [['index.html', 'This week'], ['rankings.html', 'Rankings'], ['portfolio.html', 'Portfolio'], ['lab.html', 'Lab']];
const MORE_LINKS = [
  ['leagues.html', 'Leagues'], ['compare.html', 'Compare'], ['watchlist.html', 'Watchlist'], ['activity.html', 'Activity'],
  ...(marketBackend ? [['account.html', 'Account']] : []), ['how.html', 'How it works'], ['about.html', 'About'], ['privacy.html', 'Privacy'], ['terms.html', 'Terms'],
];

/* Text tabs with a sliding underline. `root` holds <button role="tab" data-tab="x"> children; returns { select(name) }.
   onChange(name) runs when the reader picks one (by click or arrow keys), not on the first select(). */
export function textTabs(root, onChange) {
  const buttons = [...root.querySelectorAll('[role="tab"]')];
  const line = document.createElement('i');
  line.className = 'tab-line'; line.setAttribute('aria-hidden', 'true');
  root.append(line);
  const place = () => {
    const on = buttons.find((b) => b.getAttribute('aria-selected') === 'true');
    if (!on || !on.offsetWidth) return;
    line.style.width = `${on.offsetWidth}px`; line.style.transform = `translateX(${on.offsetLeft}px)`;
  };
  const select = (name, notify = false) => {
    const hit = buttons.find((b) => b.dataset.tab === name) || buttons[0];
    buttons.forEach((b) => { const on = b === hit; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; });
    place();
    if (notify) onChange?.(hit.dataset.tab);
  };
  buttons.forEach((b, i) => {
    b.addEventListener('click', () => select(b.dataset.tab, true));
    b.addEventListener('keydown', (e) => {
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!step) return;
      e.preventDefault();
      const to = buttons[(i + step + buttons.length) % buttons.length];
      to.focus(); select(to.dataset.tab, true);
    });
  });
  window.addEventListener('resize', place);
  document.fonts?.ready.then(place);
  return { select };
}

export function shell() {
  install();
  if (isMock) keepOutOfSearch();
  if (marketBackend) {   // the practice account lives on the test market, not in this browser
    document.querySelectorAll('.preview-note[data-note="play"]').forEach((p) => {
      p.innerHTML = '<strong>Play money.</strong> Practice credits with no value, on a test market. Prices come from the curve and from fans\' orders; dividends are paid once a day from trading fees.';
    });
  }
  const header = document.querySelector('[data-shell="header"]');
  if (header.dataset.ready) return;   // a page change without reload: the header and footer stay
  header.dataset.ready = '1';
  const file = location.pathname.split('/').pop() || 'index.html';
  const here = tabOf(file);
  header.className = 'site-header liquid';
  document.body.insertAdjacentHTML('afterbegin', `<svg width="0" height="0" style="position:absolute" aria-hidden="true">
    <filter id="liquid-refraction" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
      <feTurbulence type="fractalNoise" baseFrequency="0.008 0.012" numOctaves="2" seed="7" result="noise"/>
      <feGaussianBlur in="noise" stdDeviation="2" result="soft"/>
      <feDisplacementMap in="SourceGraphic" in2="soft" scale="34" xChannelSelector="R" yChannelSelector="G"/>
    </filter></svg>`);
  wireLight();
  header.innerHTML = `
    <a class="logo" href="index.html"><img src="coin-token.svg" alt="" width="28" height="28">OpenElo</a>
    <nav aria-label="Main">${NAV.map(([href, label]) => `<a href="${href}"${href === here ? ' aria-current="page"' : ''}>${label}</a>`).join('')}<button type="button" class="nav-more" data-more aria-expanded="false" aria-haspopup="true" aria-controls="more-menu">More</button></nav>
    <div class="header-end">
      <div class="search" role="search">
        <label class="visually-hidden" for="site-search">Find a player or club</label>
        <input id="site-search" type="search" placeholder="Find a player or club" autocomplete="off">
        <ul class="search-results" aria-label="Search results"></ul>
      </div>
      ${marketBackend ? '<a class="header-account" href="account.html" data-account>Sign in</a>' : ''}
      <a class="header-cta" href="#waitlist">Join the waitlist</a>
      <button class="m-search-btn" type="button" data-mobile-only aria-label="Search" aria-expanded="false">${ICON.search}</button>
    </div>`;
  const note = document.createElement('p');
  note.className = 'mock-note';
  note.innerHTML = dataSource === 'mock' ? '<strong>Mock data.</strong> <span>Every player, club and number here is fictional, generated to build the site.</span>'
    : dataSource === 'research' ? `<strong>Research preview.</strong> <span>Ratings from the research data set, not published ratings. ${marketBackend ? 'Practice credits only; dividends are paid once a day from trading fees.' : 'Market prices are simulated.'}</span>`
    : `<strong>Beta.</strong> <span>Real ratings from real results, still provisional while the formula is tested. ${marketBackend ? 'Practice credits only; dividends are paid once a day from trading fees.' : 'Market prices are simulated.'}</span>`;
  header.after(note);
  const who = () => { const a = getAuth(), link = header.querySelector('[data-account]'); if (link) { link.textContent = a.signedIn ? a.email.split('@')[0] : 'Sign in'; link.title = a.signedIn ? `Signed in as ${a.email}` : 'Sign in or create an account'; } };
  who();
  document.addEventListener('openelo:auth', who);
  wireSearch(header);
  buildTabs(here, file);
  wireMobile(header, note);
  const footer = document.querySelector('[data-shell="footer"]');
  footer.innerHTML = `
    <section id="waitlist" class="waitlist" aria-labelledby="waitlist-title">
      <h2 id="waitlist-title">Back players' ratings when the market opens</h2>
      <p>The OpenElo market will let you hold shares in players and earn as their rating climbs. Join the waitlist to hear when it opens in your country.</p>
      <form class="waitlist-form">
        <label class="visually-hidden" for="waitlist-email">Email address</label>
        <input id="waitlist-email" name="email" type="email" required autocomplete="email" placeholder="you@example.com">
        <label class="visually-hidden" for="waitlist-country">Country</label>
        <input id="waitlist-country" name="country" required autocomplete="country-name" placeholder="Your country">
        <button type="submit">Join the waitlist</button>
      </form>
      <p class="waitlist-status" role="status"></p>
    </section>
    <footer class="site-footer"><p>OpenElo rates players from public match results and minutes played. Ratings are not a valuation, a transfer fee or an offer of anything.</p>
      <nav class="footer-links" aria-label="About OpenElo"><a href="about.html">About</a><a href="how.html">How it works</a><a href="privacy.html">Privacy</a><a href="terms.html">Terms</a></nav></footer>`;
  // The waitlist exists only when CONFIG.waitlistUrl can store the address: a form that says "you're on the list" and keeps nothing is worse than none.
  if (!CONFIG.waitlistUrl) {
    footer.querySelector('#waitlist')?.remove();
    header.querySelector('.header-cta')?.remove();
    document.querySelector('[data-sheet-waitlist]')?.closest('.more-actions')?.remove();
    document.querySelectorAll('[data-waitlist-only]').forEach((el) => el.remove());
  }
  footer.querySelector('form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget, status = footer.querySelector('.waitlist-status');
    const entry = { email: form.email.value, country: form.country.value, page: location.pathname };
    if (CONFIG.waitlistUrl) {
      status.textContent = 'Adding you…';
      try {
        const r = await fetch(CONFIG.waitlistUrl, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(entry) });
        if (!r.ok) throw new Error(String(r.status));
      } catch {
        status.textContent = "That didn't go through. Please try again in a moment.";
        return;
      }
    }
    track('waitlist', { country: entry.country });
    status.textContent = `You're on the list. We'll email ${entry.email} when the market opens in ${entry.country}.`;
    form.reset();
  });
  const contact = () => {
    if (CONFIG.contactEmail) document.querySelectorAll('a[href^="mailto:hello@openelo.example"]').forEach((a) => { a.href = `mailto:${CONFIG.contactEmail}`; a.textContent = CONFIG.contactEmail; });
    else document.querySelectorAll('[data-field="contact"]').forEach((p) => { p.textContent = 'Contact details will be published when the site launches.'; });   // never show the placeholder address
  };
  contact();
  window.addEventListener('openelo:navigate', contact);
  loadAnalytics();
}

/* Analytics: off unless CONFIG.analytics names a provider. Page changes without reload are counted too. */
let analyticsOn = false;
function loadAnalytics() {
  const domain = CONFIG.analytics?.plausibleDomain;
  if (!domain || analyticsOn) return;
  analyticsOn = true;
  window.plausible = window.plausible || function () { (window.plausible.q = window.plausible.q || []).push(arguments); };
  document.head.append(Object.assign(document.createElement('script'), { defer: true, src: 'https://plausible.io/js/script.manual.js', dataset: { domain } }));
  window.plausible('pageview');
  window.addEventListener('openelo:navigate', () => window.plausible('pageview'));
}
export function track(event, props) { if (analyticsOn) window.plausible(event, { props }); }

/* The site is dark only: the pages set data-theme="dark" before anything paints. */
export const theme = () => 'dark';

/* Liquid glass catches the light where the pointer is. */
function wireLight() {
  let lit = null;
  document.addEventListener('pointermove', (event) => {
    const el = event.target.closest?.('.glass-panel, .liquid');
    if (lit && lit !== el) lit.style.setProperty('--lit', '0.55');
    lit = el;
    if (!el) return;
    const box = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${event.clientX - box.left}px`);
    el.style.setProperty('--my', `${event.clientY - box.top}px`);
    el.style.setProperty('--lit', '1');
  }, { passive: true });
}

function wireSearch(header) {
  const input = header.querySelector('#site-search');
  const list = header.querySelector('.search-results');
  let token = 0;
  input.addEventListener('input', async () => {
    const mine = ++token;
    const results = input.value.trim().length < 2 ? [] : await search(input.value);
    if (mine !== token) return;
    list.innerHTML = results.map((r) => `<li><a href="${r.kind === 'club' ? clubUrl(r.id) : playerUrl(r.id)}">${escape(r.name)}<small>${r.kind === 'club' ? 'Club, ' : ''}${escape(r.detail)}</small><span class="r">${number.format(r.rating)}</span></a></li>`).join('');
  });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') { const first = list.querySelector('a'); if (first) location.href = first.href; }
    if (event.key === 'Escape') { input.value = ''; list.innerHTML = ''; }
  });
  document.addEventListener('click', (event) => { if (!header.querySelector('.search').contains(event.target)) list.innerHTML = ''; });
}

export function notFound(what) {
  document.querySelector('main').innerHTML = `<section class="page-head"><h1>Not found</h1><p class="lede">No ${what} has this address. Check the link, or find them in the <a href="rankings.html">rankings</a>.</p></section>`;
}

/* A line chart over dates. series: [{ label, cls, values, color }]; band: [i, j] shades between two series.
   read(i) returns the readout HTML for a pointed date. moves: [{ date, from, to }] are club changes; the lines
   rise or fall in one vertical step at the date (still one unbroken line) and both clubs are named above it.
   Redraws on resize. */
export function lineChart(svg, readout, { dates, series, band, moments = [], moves = [], breaks = [], format = number.format, read, idle, pad: padIn }) {
  const all = series.flatMap((s) => s.values.filter((v) => v != null));
  const span = Math.max(...all) - Math.min(...all) || 1;
  const lo = Math.min(...all) - span * 0.08;
  const hi = Math.max(...all) + span * 0.08;
  readout.innerHTML = idle || '';
  function draw() {
    const width = svg.clientWidth;
    const height = svg.clientHeight;
    const pad = { l: 46, r: 12, t: moments.length || moves.length ? 26 : 12, b: 26, ...padIn };
    const x = (i) => pad.l + (i / Math.max(1, dates.length - 1)) * (width - pad.l - pad.r);
    const y = (v) => pad.t + (1 - (v - lo) / (hi - lo)) * (height - pad.t - pad.b);
    const path = (values) => values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
    const moved = moves.map((m) => [dates.indexOf(m.date), m]).filter(([i]) => i > 0);
    const stepAt = new Set(moved.map(([i]) => i));
    // the same line, with a vertical step at each club change instead of a slanted segment
    const stepped = (values) => values.map((v, i) => `${stepAt.has(i) ? `L${x(i).toFixed(1)},${y(values[i - 1]).toFixed(1)}` : ''}${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
    const ticks = niceTicks(lo, hi, 4);
    const labels = axisLabels(dates, x, width);
    let bandPath = '';
    if (band) {
      const [a, b] = band.map((k) => series[k].values);
      bandPath = `${path(a, [])}${b.map((_, i) => `L${x(b.length - 1 - i).toFixed(1)},${y(b[b.length - 1 - i]).toFixed(1)}`).join('')}Z`;
    }
    const pinned = moments.map((m) => [dates.indexOf(m.date), m]).filter(([i]) => i >= 0);
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.innerHTML = `
      <defs><linearGradient id="bandFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFD66B" stop-opacity="0.22"/><stop offset="1" stop-color="#FFD66B" stop-opacity="0.04"/></linearGradient></defs>
      <g class="grid">${ticks.map((v) => `<line x1="${pad.l}" x2="${width - pad.r}" y1="${y(v)}" y2="${y(v)}"/><text x="${pad.l - 8}" y="${y(v) + 4}" text-anchor="end">${format(v)}</text>`).join('')}</g>
      <g class="axis">${labels.map(([i, text]) => `<text x="${x(i)}" y="${height - 6}" text-anchor="${i === 0 ? 'start' : 'middle'}">${text}</text>`).join('')}</g>
      ${band ? `<path class="band" d="${bandPath}"/>` : ''}
      ${moved.map(([i, m]) => `<g class="move"><line x1="${x(i)}" x2="${x(i)}" y1="${pad.t - 6}" y2="${height - pad.b}"/>
        <text x="${x(i) - 8}" y="${pad.t - 10}" text-anchor="end">${escape(m.from)}</text><text x="${x(i) + 8}" y="${pad.t - 10}" text-anchor="start">${escape(m.to)}</text></g>`).join('')}
      ${series.map((s) => `<path class="line ${s.cls}" d="${stepped(s.values)}"/>`).join('')}
      ${pinned.map(([i, m]) => `<g class="moment"><line x1="${x(i)}" x2="${x(i)}" y1="${pad.t - 6}" y2="${height - pad.b}"/>
        <circle cx="${x(i)}" cy="${y(series[0].values[i])}" r="4.5"/>
        <text x="${x(i) + (i > dates.length * 0.7 ? -8 : 8)}" y="${pad.t - 10}" text-anchor="${i > dates.length * 0.7 ? 'end' : 'start'}">${escape(m.text)}</text></g>`).join('')}
      <g class="cursor" visibility="hidden"><line y1="${pad.t}" y2="${height - pad.b}"/>${series.map((s) => `<circle r="4.5" fill="${s.color}"/>`).join('')}</g>`;
    const cursor = svg.querySelector('.cursor');
    const show = (i) => {
      cursor.setAttribute('visibility', 'visible');
      const line = cursor.querySelector('line');
      line.setAttribute('x1', x(i)); line.setAttribute('x2', x(i));
      cursor.querySelectorAll('circle').forEach((c, k) => { c.setAttribute('cx', x(i)); c.setAttribute('cy', y(series[k].values[i])); });
      if (read) readout.innerHTML = read(i);
    };
    const pick = (event) => {
      const box = svg.getBoundingClientRect();
      const i = Math.round(((event.clientX - box.left - pad.l) / (box.width - pad.l - pad.r)) * (dates.length - 1));
      show(Math.max(0, Math.min(dates.length - 1, i)));
    };
    svg.onpointermove = pick;
    svg.onpointerdown = pick;
    svg.onpointerleave = () => { cursor.setAttribute('visibility', 'hidden'); readout.innerHTML = idle || ''; };
  }
  draw();
  new ResizeObserver(draw).observe(svg);
}

/* Axis labels that never touch: the calendar step follows the span (every month under 8 months, every quarter under
   2.5 years, otherwise each year), and a label is skipped when it would sit within 46px of the one before. [[index, text]] */
function axisLabels(dates, x, width) {
  const months = (d) => d.getUTCFullYear() * 12 + d.getUTCMonth();
  const first = asDate(dates[0]), span = months(asDate(dates[dates.length - 1])) - months(first);
  const step = span <= 8 ? 1 : span <= 30 ? 3 : 12;
  const seen = new Set(), out = [];
  dates.forEach((iso, i) => {
    const d = asDate(iso), key = months(d);
    if (seen.has(key)) return;
    seen.add(key);
    if (i !== 0 && d.getUTCMonth() % step !== 0) return;
    const month = d.toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' });
    out.push([i, step === 12 ? String(d.getUTCFullYear()) : d.getUTCMonth() === 0 || i === 0 ? `${month} ${d.getUTCFullYear()}` : month]);
  });
  const kept = [];
  for (const label of out) {
    if (!kept.length || x(label[0]) - x(kept[kept.length - 1][0]) >= (width < 520 ? 56 : 46) + (label[1].length > 4 ? 22 : 0)) kept.push(label);
  }
  return kept;
}

function niceTicks(lo, hi, count) {
  const raw = (hi - lo) / count;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= raw) || raw;
  const ticks = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) ticks.push(Math.round(v * 100) / 100);
  return ticks;
}

/* A crest for a club, league or national team. Uses data's `crest` image when there is one, otherwise a tinted monogram,
   so every name has the same shape in the layout. Decorative: the name is always written next to it. */
let crestMap = {};
try { const r = await fetch('/crests/crests.json'); if (r.ok) crestMap = await r.json(); } catch { /* none: initials */ }
/* Leagues and nations have no crest files yet: show the image only when there is one, never initials. */
export function badge(name, url) { return url || crestMap[name] ? crest(name, url) : ''; }
export function crest(name, url) {
  if (!url && crestMap[name]) url = `/crests/${crestMap[name]}`;
  if (url) return `<img class="crest" src="${escape(url)}" alt="" width="20" height="20" loading="lazy">`;
  const words = String(name || '?').replace(/^(FC|CD|SD|UD|CF|SC|Real|Atlético|Deportivo|Racing)\s+/i, '').split(/\s+/).filter(Boolean);
  const mono = words.length > 1 ? words[0][0] + words[1][0] : (words[0] || '?').slice(0, 2);
  return `<span class="crest crest-mono" aria-hidden="true">${escape(mono.toUpperCase())}</span>`;
}

export function moverRow(r, { showClub = true } = {}) {
  return `<li class="mover"><a href="${playerUrl(r.id)}">${escape(r.name)}</a>
    <small>${showClub ? `${crest(r.club, r.clubCrest)}${escape(r.club)}. ` : ''}${escape(r.note || '')}</small>
    <span class="e">${number.format(r.rating)}</span><span class="c ${direction(r.change)}">${signed(r.change)}</span></li>`;
}

/* Mock data must never be indexed. Every committed page already says noindex; this repeats it at run time for the case
   where something removed the tag, and drops any canonical link. See frontend/web/build/README.md. */
function keepOutOfSearch() {
  let tag = document.querySelector('meta[name="robots"]');
  if (!tag) { tag = document.createElement('meta'); tag.name = 'robots'; document.head.append(tag); }
  tag.content = 'noindex, nofollow';
  document.querySelector('link[rel="canonical"]')?.remove();
}

/* ---------- phones: bottom tabs, a More sheet, search that opens on tap, a header that gets out of the way ----------
   Everything here is hidden by default (data-mobile-only) and shown by mobile.css, which only loads on phones. */
const ico = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = {
  search: ico('<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>'),
  week: ico('<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>'), rankings: ico('<path d="M5 20V10M12 20V4M19 20v-7"/>'),
  portfolio: ico('<path d="M12 3v9h9a9 9 0 1 1-9-9zM15 3.5A9 9 0 0 1 20.5 9H15z"/>'),
  lab: ico('<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3"/>'),
  more: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></svg>',
};
const TABS = [['index.html', 'This week', 'week'], ['rankings.html', 'Rankings', 'rankings'], ['portfolio.html', 'Portfolio', 'portfolio'], ['lab.html', 'Lab', 'lab']];

function buildTabs(here, file) {
  document.body.insertAdjacentHTML('beforeend', `
    <div class="more-sheet liquid" id="more-menu" data-more-sheet hidden>
      <ul>${MORE_LINKS.map(([href, label]) => `<li><a href="${href}"${href === file ? ' aria-current="page"' : ''}>${label}</a></li>`).join('')}</ul>
      <div class="more-actions"><a class="button button-gold" href="#waitlist" data-sheet-waitlist>Join the waitlist</a></div>
    </div>
    <nav class="tabbar liquid" data-mobile-only aria-label="Pages">
      <div>${TABS.map(([href, label, icon]) => `<a href="${href}"${href === here ? ' aria-current="page"' : ''}>${ICON[icon]}<span>${label}</span></a>`).join('')}<button type="button" data-more aria-expanded="false" aria-haspopup="true" aria-controls="more-menu">${ICON.more}<span>More</span></button></div>
    </nav>`);
}

function wireMobile(header, note) {
  const phone = matchMedia('(max-width: 860px), (max-height: 500px)');
  const searchBtn = header.querySelector('.m-search-btn'), input = header.querySelector('#site-search');
  searchBtn.addEventListener('click', () => {
    const open = header.classList.toggle('search-open');
    searchBtn.setAttribute('aria-expanded', String(open));
    if (open) input.focus(); else { input.value = ''; header.querySelector('.search-results').innerHTML = ''; }
  });
  note.addEventListener('click', () => note.classList.toggle('open'));

  // the header leaves when you scroll down and returns when you scroll up
  let last = window.scrollY;
  window.addEventListener('scroll', () => {
    const y = window.scrollY;
    if (!phone.matches || header.classList.contains('search-open')) { header.classList.remove('is-hidden'); last = y; return; }
    if (y > last + 8 && y > 140) header.classList.add('is-hidden');
    else if (y < last - 8 || y < 60) header.classList.remove('is-hidden');
    last = y;
  }, { passive: true });

  const sheet = document.querySelector('[data-more-sheet]'), moreBtns = [...document.querySelectorAll('[data-more]')];
  const setSheet = (open) => { sheet.hidden = !open; moreBtns.forEach((b) => b.setAttribute('aria-expanded', String(open))); };
  moreBtns.forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); setSheet(sheet.hidden); }));
  sheet.addEventListener('click', (e) => { if (e.target.closest('a')) setSheet(false); });
  document.addEventListener('click', (e) => { if (!sheet.hidden && !sheet.contains(e.target)) setSheet(false); });
  window.addEventListener('openelo:navigate', () => { setSheet(false); header.classList.remove('is-hidden', 'search-open'); });
}
