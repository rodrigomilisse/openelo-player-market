import { useEffect, useMemo, useState } from 'react';
import { Chart } from '../components/Chart';
import { Badge, Change, Crest, Segmented, Sheet } from '../components/ui';
import { Back } from '../components/Back';
import { getClub, getClubs, getLeagues, getMarket, getPlayer, getRankings, getWeek, loadInactive, marketIsReal, supportsInactive } from '../lib/data';
import { day, int, MINUS, ordinal, signedInt, marketValue, payYield, pctYear } from '../lib/format';
import { useMedia } from '../lib/prefs';
import { href, navigate, rankingsHash, slug } from '../lib/router';
import { useWallet } from '../lib/store';

const go = (h: string) => (e: { target: EventTarget }) => { if (!(e.target as Element).closest('a')) navigate(h); };

/* ---------------- This week: who rose and who fell among the 250 highest rated players ---------------- */
function MoverList({ title, list }: { title: string; list: any[] }) {
  return (
    <section className="section" aria-label={title}>
      <h2>{title}</h2>
      <p className="small muted">Among the 250 highest rated players.</p>
      {list.length === 0 ? <p className="empty">Nobody this matchday.</p> : (
      <ul className="rows">{list.map((x) => (
        <li key={x.id}><a className="row" href={href.player(x.id)} style={{ gridTemplateColumns: 'minmax(0,1fr) auto 56px' }}>
          <span>{x.name}<span className="tiny faint" style={{ display: 'block' }}>{x.club ? <><Crest name={x.club} url={x.clubCrest} />{x.club}. </> : null}{x.note}</span></span>
          <span className="rating small">{int(x.rating)}</span><span className="num"><Change v={x.change} fmt={signedInt} /></span>
        </a></li>))}</ul>)}
    </section>
  );
}

export function Week() {
  const w = useMemo(() => getWeek(), []);
  return (
    <div className="page">
      <div className="head">
        <div><h1>This week</h1><p className="sub">Matchday {w.matchday}. Ratings as of {day(w.asOf)}.</p></div>
      </div>
      <div className="cols">
        <MoverList title="Biggest risers" list={w.risers} />
        <MoverList title="Biggest fallers" list={w.fallers} />
      </div>
    </div>
  );
}

/* ---------------- Rankings: players, clubs, leagues; watched players are a filter ---------------- */
type What = 'players' | 'clubs' | 'leagues';
// What the table can be sorted by: label, value, and the order of a first click (text and age go up, numbers go down).
const SORTS: Record<string, [string, (p: any) => number | string, 'asc' | 'desc']> = {
  rating: ['OpenElo', (p) => p.rating, 'desc'], week: ['Last match', (p) => p.week, 'desc'], season: ['This season', (p) => p.season, 'desc'], age: ['Age', (p) => p.age ?? 99, 'asc'],
  price: ['Market value', (p) => p.mv, 'desc'], value: ['Pays a year, % of price', (p) => p.yld ?? -1, 'desc'], rising: ['Price rising this week', (p) => p.priceWeek, 'desc'],
  name: ['Name', (p) => p.name, 'asc'], club: ['Club', (p) => p.club, 'asc'],
};
const cmp = (a: number | string, b: number | string) => (typeof a === 'string' ? a.localeCompare(String(b)) : a - (b as number));
export function Rankings({ preset, params = {} }: { preset?: 'watching' | 'leagues'; params?: Record<string, string> }) {
  const w = useWallet();
  const [what, setWhat] = useState<What>(preset === 'leagues' ? 'leagues' : (['players', 'clubs', 'leagues'].includes(params.by) ? params.by : 'players') as What);
  const [sort, setSort] = useState(SORTS[params.sort] ? params.sort : 'rating');
  const [dir, setDir] = useState<'asc' | 'desc'>(params.dir === 'asc' || params.dir === 'desc' ? params.dir : SORTS[SORTS[params.sort] ? params.sort : 'rating'][2]);
  const sortBy = (k: string) => { if (k === sort) setDir((d) => (d === 'asc' ? 'desc' : 'asc')); else { setSort(k); setDir(SORTS[k][2]); } };
  const [q, setQ] = useState((params.q ?? '').replace(/-/g, ' ')); const [league, setLeague] = useState(params.league ?? ''); const [club, setClub] = useState(params.club ?? ''); const [pos, setPos] = useState(params.pos ? params.pos[0].toUpperCase() + params.pos.slice(1) : ''); const [age, setAge] = useState(params.age ?? '');
  const [watched, setWatched] = useState(preset === 'watching' || !!params.watched); const [mine, setMine] = useState(!!params.mine); const [inactive, setInactive] = useState(supportsInactive && !!params.inactive); const [limit, setLimit] = useState(60);
  // keep the view in the address, so it can be linked (replaceState: no history entry, no scroll)
  useEffect(() => { if (preset) return; const h = rankingsHash({ by: what === 'players' ? '' : what, sort: sort === 'rating' ? '' : sort, dir: dir === SORTS[sort][2] ? '' : dir, q: slug(q), league, club, pos: slug(pos), age, watched, mine, inactive }); if (h !== location.hash) history.replaceState(history.state, '', h); }, [preset, what, sort, q, league, club, pos, age, watched, mine, inactive, dir]);
  const R = useMemo(() => getRankings(), [inactive]); const M = useMemo(() => new Map(getMarket().players.map((m: any) => [m.id, m])), []);
  const players = useMemo(() => R.players.map((p: any) => { const m: any = M.get(p.id); return { ...p, price: m?.price ?? 0, mv: m?.value ?? 0, yld: payYield(m?.payoutDay, m?.buyPrice), priceWeek: m?.week ?? 0, payoutDay: m?.payoutDay ?? 0, spark: m?.spark ?? [0, 0] }; }), [R, M]);
  const clubsAll = useMemo(() => getClubs(), []); const L = useMemo(() => getLeagues(), []);
  const leagues = [...new Map(players.map((p: any) => [p.leagueId, p.league])).entries()] as [string, string][];
  const clubsIn = ([...new Map(players.filter((p: any) => !league || p.leagueId === league).map((p: any) => [p.clubId, p.club])).entries()] as [string, string][]).sort((a, b) => a[1].localeCompare(b[1]));
  const qs = slug(q);
  const list = players.filter((p: any) => (inactive || p.active !== false) && (!qs || slug(p.name).includes(qs)) && (!league || p.leagueId === league) && (!club || p.clubId === club) && (!pos || p.position === pos)
    && (!age || (age === 'u21' ? p.age <= 21 : age === '22-27' ? p.age >= 22 && p.age <= 27 : p.age >= 28)) && (!watched || w.watch.includes(p.id)) && (!mine || (w.positions[p.id]?.shares ?? 0) > 0))
    .sort((a: any, b: any) => (dir === 'asc' ? 1 : -1) * cmp(SORTS[sort][1](a), SORTS[sort][1](b)));
  const Th = ({ k, className = '', children }: { k: string; className?: string; children: any }) => (
    <th className={className} aria-sort={sort === k ? (dir === 'asc' ? 'ascending' : 'descending') : undefined}>
      <button type="button" className={`sorth ${sort === k ? 'on' : ''}`} onClick={() => sortBy(k)}>{children}<span aria-hidden="true" className="arr">{sort === k ? (dir === 'asc' ? '\u25B2' : '\u25BC') : '\u25BD'}</span></button>
    </th>);
  const [sheet, setSheet] = useState(false);
  const [openLeague, setOpenLeague] = useState('');
  const active = [league, club, pos, age].filter(Boolean).length + (watched ? 1 : 0) + (mine ? 1 : 0) + (inactive ? 1 : 0);
  const clear = () => { setLeague(''); setClub(''); setPos(''); setAge(''); setWatched(false); setMine(false); setInactive(false); };
  const controls = (k: string) => (<>
    <label className="sr" htmlFor={`f-l-${k}`}>League</label><select id={`f-l-${k}`} value={league} onChange={(e) => { setLeague(e.target.value); setClub(''); }}><option value="">All leagues</option>{leagues.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select>
    <label className="sr" htmlFor={`f-c-${k}`}>Club</label><select id={`f-c-${k}`} value={club} onChange={(e) => setClub(e.target.value)}><option value="">All clubs</option>{clubsIn.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select>
    <label className="sr" htmlFor={`f-p-${k}`}>Position</label><select id={`f-p-${k}`} value={pos} onChange={(e) => setPos(e.target.value)}><option value="">All positions</option>{['Goalkeeper', 'Defender', 'Midfielder', 'Forward'].map((x) => <option key={x}>{x}</option>)}</select>
    <label className="sr" htmlFor={`f-a-${k}`}>Age</label><select id={`f-a-${k}`} value={age} onChange={(e) => setAge(e.target.value)}><option value="">All ages</option><option value="u21">21 and under</option><option value="22-27">22 to 27</option><option value="28">28 and over</option></select>
    <label className="check"><input type="checkbox" checked={watched} onChange={(e) => setWatched(e.target.checked)} />Watched only</label>
    <label className="check"><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} />I hold</label>
    <label className="check" title="No match in the last 365 days. Unranked, and they earn no dividend."><input type="checkbox" checked={inactive} disabled={!supportsInactive} onChange={async (e) => { const on = e.target.checked; if (on) await loadInactive(); setInactive(on); }} />Inactive players{!supportsInactive && <span className="tiny faint">&nbsp;(with live ratings)</span>}</label>
    {active > 0 && k === 'd' && <button type="button" className="link small" onClick={clear}>Clear filters</button>}
  </>);
  return (
    <div className="page">
      <div className="head"><div><h1>{watched ? 'Players you watch' : 'Rankings'}</h1><p className="sub">{what === 'players' ? 'Every rated player. Change what you rank by, and filter.' : what === 'clubs' ? 'Every club by its current rating.' : 'Leagues ranked by their clubs’ average rating. Select one to see its clubs.'}</p></div></div>
      <Segmented label="What to rank" value={what} onChange={(v) => { setWhat(v); setLimit(60); }} options={[{ value: 'players', label: 'Players' }, { value: 'clubs', label: 'Clubs' }, { value: 'leagues', label: 'Leagues' }]} />
      {what === 'players' && (<>
        <div className="filters" role="group" aria-label="Find and rank">
          <label className="sr" htmlFor="f-q">Filter by name</label><input id="f-q" type="search" placeholder="Filter by name…" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" style={{ flex: '1 1 200px' }} />
          <label className="sr" htmlFor="f-sort">Rank by</label><select id="f-sort" value={sort} onChange={(e) => { setSort(e.target.value); setDir(SORTS[e.target.value][2]); }} style={{ flex: '0 1 auto' }}>{Object.entries(SORTS).map(([k, [l]]) => <option key={k} value={k}>Rank by {l === 'OpenElo' ? l : l.toLowerCase()}</option>)}</select>
          <button type="button" className="btn press" onClick={() => setDir((d) => (d === 'asc' ? 'desc' : 'asc'))} aria-label={dir === 'asc' ? 'Lowest first; switch to highest first' : 'Highest first; switch to lowest first'}>{dir === 'asc' ? '\u25B2' : '\u25BC'}</button>
          <button type="button" className="btn press hide-desk" onClick={() => setSheet(true)}>Filters{active ? ` (${active})` : ''}</button>
        </div>
        <div className="filters hide-phone" role="group" aria-label="Filters">{controls('d')}</div>
        <Sheet open={sheet} onClose={() => setSheet(false)} title="Filters">
          <div className="stack">{controls('m')}</div>
          <div className="filters" style={{ marginTop: 16 }}><button type="button" className="btn press" onClick={clear}>Clear all</button><button type="button" className="btn primary press" style={{ flex: 1 }} onClick={() => setSheet(false)}>Show {int(list.length)} {list.length === 1 ? 'player' : 'players'}</button></div>
        </Sheet>
        <p className="small muted">{int(list.length)} {list.length === 1 ? 'player' : 'players'}{marketIsReal ? '. Play credits.' : '. Prices are simulated on play credits.'} Click a column to sort by it; click again to reverse.</p>
        {list.length === 0 ? <p className="empty">{watched ? 'You’re not watching anyone yet. Open a player and press Watch to follow him here.' : mine ? 'You don’t hold any shares yet. Open a player to buy some.' : 'No player matches these filters. Clear one to see more.'}</p> : (
          <div style={{ overflowX: 'auto' }}><table>
            <thead><tr><th>#</th><Th k="name">Player</Th><Th k="club" className="hide-phone">Club</Th><Th k="rating" className="num">OpenElo</Th><Th k="week" className="num hide-phone">Last match</Th><Th k="season" className="num hide-phone">Season</Th><Th k="age" className="num hide-phone">Age</Th><Th k="price" className="num">Market value</Th><Th k="value" className="num"><span title="What one share pays in a year at today's figures, as a percentage of what a share costs to buy now">Pays a year</span></Th></tr></thead>
            <tbody>{list.slice(0, limit).map((p: any, i: number) => (
              <tr key={p.id} className={`row ${p.active === false ? 'inactive' : ''}`} onClick={go(href.player(p.id))}>
                <td className="faint">{p.active === false ? '\u2013' : sort === 'rating' && dir === 'desc' && !q && !league && !club && !pos && !age && !watched && !mine ? p.rank : i + 1}</td>
                <td><a href={href.player(p.id)}>{p.name}</a>{p.active === false && <span className="tag">Inactive</span>}<span className="tiny faint" style={{ display: 'block' }}>{p.position}<span className="hide-desk">, <Crest name={p.club} />{p.club}</span></span></td>
                <td className="hide-phone muted"><a href={href.club(p.clubId)}><Crest name={p.club} />{p.club}</a></td>
                <td className="num rating">{int(p.rating)}</td><td className="num hide-phone"><Change v={p.week} fmt={signedInt} /></td><td className="num hide-phone"><Change v={p.season} fmt={signedInt} /></td>
                <td className="num hide-phone">{p.age ?? '\u2013'}</td><td className="num">{marketValue(p.mv)}</td><td className="num rating">{pctYear(p.yld)}</td>
              </tr>))}</tbody>
          </table></div>)}
        {list.length > limit && <button type="button" className="btn press" style={{ alignSelf: 'center' }} onClick={() => setLimit((l) => l + 120)}>Show more players</button>}
      </>)}
      {what === 'clubs' && (
        <table><thead><tr><th>#</th><th>Club</th><th className="hide-phone">League</th><th className="num">Rating</th><th className="num">Last match</th><th className="num hide-phone">Points</th></tr></thead>
          <tbody>{clubsAll.map((c: any) => <tr key={c.id} className="row" onClick={go(href.club(c.id))}><td className="faint">{c.rank}</td><td><a href={href.club(c.id)}><Crest name={c.name} url={c.crest} />{c.name}</a></td><td className="hide-phone muted">{c.league.name}</td><td className="num rating">{int(c.rating)}</td><td className="num"><Change v={c.week} fmt={signedInt} /></td><td className="num hide-phone">{c.points}</td></tr>)}</tbody></table>)}
      {what === 'leagues' && (<>
        <table><thead><tr><th>#</th><th>League</th><th className="hide-phone">Country</th><th className="num">Average rating</th><th className="num hide-phone">Clubs</th><th className="hide-phone">Strongest club</th><th className="num"><span className="sr">Show clubs</span></th></tr></thead>
          <tbody>{L.leagues.slice().sort((x: any, y: any) => y.rating - x.rating).map((l: any, i: number) => { const top = l.clubs.slice().sort((x: any, y: any) => y.rating - x.rating)[0]; const isOpen = openLeague === l.id; return [
            <tr key={l.id} className="row" onClick={() => setOpenLeague(isOpen ? '' : l.id)}>
              <td className="faint">{i + 1}</td><td><button type="button" className="link" style={{ textDecoration: 'none' }} aria-expanded={isOpen} aria-controls={`lg-${l.id}`}>{l.name}</button><span className="tiny faint hide-desk" style={{ display: 'block' }}>{l.country}, {l.clubs.length} clubs</span></td>
              <td className="hide-phone muted">{l.country}</td><td className="num rating">{int(l.rating)}</td><td className="num hide-phone">{l.clubs.length}</td>
              <td className="hide-phone"><a className="link" href={href.club(top.id)}><Crest name={top.name} />{top.name}</a> <span className="rating small">{int(top.rating)}</span></td>
              <td className="num muted small">{isOpen ? 'Hide clubs' : 'Show clubs'}</td>
            </tr>,
            isOpen && <tr key={l.id + '-clubs'}><td colSpan={7} style={{ padding: '4px 0 20px' }} id={`lg-${l.id}`}>
              <table><thead><tr><th>Table</th><th>Club</th><th className="num">Rating</th><th className="num hide-phone">By rating</th><th className="num">Points</th><th className="num hide-phone">Goal difference</th></tr></thead>
                <tbody>{l.clubs.slice().sort((x: any, y: any) => x.table - y.table).map((c: any) => { const rr = l.clubs.slice().sort((x: any, y: any) => y.rating - x.rating).findIndex((x: any) => x.id === c.id) + 1; return <tr key={c.id} className="row" onClick={go(href.club(c.id))}><td className="faint">{c.table}</td><td><a href={href.club(c.id)}>{c.name}</a></td><td className="num rating">{int(c.rating)}</td><td className="num hide-phone">{ordinal(rr)}</td><td className="num">{c.points}</td><td className="num hide-phone">{c.gd > 0 ? `+${c.gd}` : c.gd < 0 ? `${MINUS}${-c.gd}` : 0}</td></tr>; })}</tbody></table>
              <p className="tiny faint hide-phone" style={{ marginTop: 8 }}>By rating is where each club would sit if the table followed its OpenElo.</p>
            </td></tr>]; })}</tbody></table>
        <p className="small muted">Comparing leagues needs results between them, from European competitions; in this preview they are simulated.</p>
      </>)}
    </div>
  );
}

/* ---------------- Club ---------------- */
export function Club({ id }: { id: string }) {
  const c = useMemo(() => getClub(id), [id]); const desk = useMedia('(min-width: 900px)'); const [all, setAll] = useState(false);
  if (!c) return <div className="page narrow"><h1>We couldn’t find that club</h1><p className="muted"><a className="link" href={href.rankings}>Browse the rankings</a> instead.</p></div>;
  const max = Math.max(...c.squad.map((s: any) => Math.abs(s.gap)));
  const results = [...c.matches].reverse();
  return (
    <div className="page">
      <Back />
      <div className="head"><div><h1><Crest name={c.name} url={c.crest} />{c.name}</h1><p className="sub"><Badge name={c.league.name} url={c.league.crest} />{c.league.name}. {ordinal(c.rank.table)} in the table with {c.rank.points} points.</p></div></div>
      <div className="halves">
        <p className="bridge">A club’s rating is where every one of its players starts</p>
        <section className="half player" aria-labelledby="cr">
          <div><h2 className="lab" id="cr">Club rating</h2><span className="big rating">{int(c.rating)}</span><p className="small muted" style={{ marginTop: 8 }}><Change v={c.change.season} fmt={signedInt} /> this season, <Change v={c.change.lastMatch} fmt={signedInt} /> in the last match. {ordinal(c.rank.world)} of {c.rank.worldOf} clubs, {ordinal(c.rank.league)} in its league.</p></div>
          <Chart dates={c.history.map((h: any) => h.date)} height={desk ? 160 : 140} fmt={int} area={false} ticks={3} series={[{ name: 'Club rating', values: c.history.map((h: any) => h.rating), color: 'var(--rating)' }]} label={`${c.name}'s rating over the season.`} />
          <section className="section" aria-labelledby="res"><h3 id="res">Results</h3>
            <ul className="rows">{(all ? results : results.slice(0, 8)).map((m: any) => <li key={m.date} className="row" style={{ gridTemplateColumns: 'minmax(0,1fr) 52px 52px' }}><span>{m.goalsFor}{'–'}{m.goalsAgainst} {m.home ? 'vs' : 'at'} <a className="link" href={href.club(m.opponentId)}>{m.opponent}</a><span className="tiny faint" style={{ display: 'block' }}>{day(m.date)}</span></span><span className="num"><Change v={m.change} fmt={signedInt} /></span><span className="num rating">{int(m.rating)}</span></li>)}</ul>
            <button type="button" className="link small" style={{ alignSelf: 'flex-start' }} onClick={() => setAll((v) => !v)}>{all ? 'Show fewer' : `Show all ${results.length} results`}</button>
          </section>
        </section>
        <section className="half share" aria-labelledby="carry">
          <div><h2 id="carry">Who carries the team</h2><p className="small muted" style={{ marginTop: 4 }}>Each player’s rating above or below the club’s. Starters who score and get picked for their country rise above it.</p></div>
          <ul className="rows">{c.squad.map((s: any) => (
            <li key={s.id}><a className="row" href={href.player(s.id)} style={{ gridTemplateColumns: 'minmax(0,1fr) 120px 56px' }}>
              <span>{s.name}<span className="tiny faint" style={{ display: 'block' }}>{s.position}, {s.age}, {s.starts} starts</span></span>
              <span className="rel" style={{ height: 10 }} aria-hidden="true"><i style={{ position: 'absolute', top: 0, bottom: 0, borderRadius: 3, left: s.gap >= 0 ? '50%' : `${50 - (Math.abs(s.gap) / max) * 50}%`, width: `${(Math.abs(s.gap) / max) * 50}%`, background: s.gap >= 0 ? 'var(--rating)' : 'var(--down)', opacity: 0.8 }} /><i style={{ position: 'absolute', left: '50%', top: -3, bottom: -3, width: 1, background: 'var(--line)' }} /></span>
              <span className="num"><span className="rating">{int(s.rating)}</span><span className="tiny faint" style={{ display: 'block' }}>{signedInt(s.gap)}</span></span>
            </a></li>))}</ul>
        </section>
      </div>
    </div>
  );
}

/* ---------------- Compare ---------------- */
export function Compare({ a, b }: { a?: string; b?: string }) {
  const R = useMemo(() => getRankings().players, []);
  const A = getPlayer(a || R[0].id) ?? getPlayer(R[0].id), B = getPlayer(b || R[1].id) ?? getPlayer(R[1].id);
  const desk = useMedia('(min-width: 900px)');
  const set = (which: 'a' | 'b', v: string) => { location.hash = href.compare(which === 'a' ? v : A.id, which === 'b' ? v : B.id); };
  const gap = A.rating - B.rating;
  const keys = A.parts.map((p: any) => p.key);
  const pick = (which: 'a' | 'b', cur: any) => (<><label className="sr" htmlFor={`cmp-${which}`}>{which === 'a' ? 'First player' : 'Second player'}</label>
    <select id={`cmp-${which}`} value={cur.id} onChange={(e) => set(which, e.target.value)}>{R.slice(0, 400).map((p: any) => <option key={p.id} value={p.id}>{p.name}, {p.club} ({int(p.rating)})</option>)}{!R.slice(0, 400).some((p: any) => p.id === cur.id) && <option value={cur.id}>{cur.name}</option>}</select></>);
  return (
    <div className="page">
      <Back />
      <div className="head"><div><h1>Compare two players</h1><p className="sub">Part by part, and their seasons side by side.</p></div></div>
      <div className="filters">{pick('a', A)}<span className="muted">and</span>{pick('b', B)}</div>
      <p className="small" style={{ fontSize: 18 }}><a className="link" href={href.player(A.id)}>{A.name}</a> is rated <b className="rating">{int(A.rating)}</b>, {gap === 0 ? 'level with' : `${int(Math.abs(gap))} ${gap > 0 ? 'above' : 'below'}`} <a className="link" href={href.player(B.id)}>{B.name}</a> at <b>{int(B.rating)}</b>.</p>
      <div className="halves">
        <section className="half player" aria-label="Part by part">
          <h2>Part by part</h2>
          <table><thead><tr><th>Part</th><th className="num">{A.shortName}</th><th className="num">{B.shortName}</th><th className="num">Difference</th></tr></thead>
            <tbody>{keys.map((k: string, i: number) => { const x = A.parts[i].value, y = B.parts.find((p: any) => p.key === k).value; return <tr key={k}><td className="muted">{i === 0 ? 'Club rating' : A.parts[i].label.replace(/^(Vale|.*FC)$/, 'Club')}</td><td className="num">{int(x)}</td><td className="num">{int(y)}</td><td className="num"><Change v={Math.round(x - y)} fmt={signedInt} /></td></tr>; })}
              <tr><td><b>OpenElo</b></td><td className="num rating"><b>{int(A.rating)}</b></td><td className="num"><b>{int(B.rating)}</b></td><td className="num"><Change v={gap} fmt={signedInt} /></td></tr></tbody></table>
        </section>
        <section className="half share" aria-label="Their seasons">
          <h2>Their seasons</h2>
          <div className="legend"><span><i style={{ background: 'var(--rating)' }} />{A.name}</span><span><i style={{ background: 'var(--rival)' }} />{B.name}</span></div>
          <Chart dates={A.history.map((h: any) => h.date)} height={desk ? 220 : 170} fmt={int} area={false} active={null} ticks={3}
            series={[{ name: A.shortName, values: A.history.map((h: any) => h.rating), color: 'var(--rating)' }, { name: B.shortName, values: B.history.slice(-A.history.length).map((h: any) => h.rating), color: 'var(--rival)' }]} label={`${A.name} and ${B.name} over the season.`} />
        </section>
      </div>
    </div>
  );
}
