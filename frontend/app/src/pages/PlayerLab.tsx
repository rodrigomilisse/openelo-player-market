import { useMemo, useState } from 'react';
import { Change, Segmented } from '../components/ui';
import { getClubs } from '../lib/data';
import { int, MINUS, signedInt } from '../lib/format';
import { GOAL_PTS, ASSIST_PTS } from '@mock';

const signedPart = (v: number) => (v > 0 ? `+${int(v)}` : v < 0 ? `${MINUS}${int(-v)}` : '0');

/* The player lab: change his club, how often he plays, his goals and assists per 90 and his national-team minutes, and see his rating.
   Points follow the candidate formula (research/BRIEF-player-rating.md): 119 a goal and 59 an assist per 90, up to 100 for a full national-team load. */
export function PlayerLab({ p }: { p: any }) {
  const clubs = useMemo(() => getClubs().filter((c: any) => c.id !== p.club.id), [p.club.id]);
  const rumoured = clubs.filter((c: any) => p.rumours?.includes(c.id));
  const [clubId, setClub] = useState<string>('same');
  const [role, setRole] = useState<'same' | 'rotation' | 'bench'>('same');
  const [g, setG] = useState(0), [a, setA] = useState(0), [nt, setNt] = useState(0);
  const parts = Object.fromEntries(p.parts.map((x: any) => [x.key, x.value]));
  const sel = { same: parts.selection, rotation: Math.min(parts.selection, -110), bench: Math.min(parts.selection, -230) }[role];
  const club = clubId === 'same' ? null : clubs.find((c: any) => c.id === clubId) ?? null;
  const clubPart = club ? club.rating : parts.club;
  const dGoals = Math.round(GOAL_PTS * g + ASSIST_PTS * a), dNat = Math.round(nt);
  const projected = clubPart + sel + parts.goals + dGoals + parts.national + dNat + parts.absence, change = projected - p.rating;
  const touched = !!club || role !== 'same' || g !== 0 || a !== 0 || nt !== 0;
  const byLeague: Record<string, any[]> = {}; clubs.forEach((c: any) => (byLeague[c.league.name] ||= []).push(c));
  const num = (set: (v: number) => void) => (e: React.ChangeEvent<HTMLInputElement>) => set(Number.isFinite(e.target.valueAsNumber) ? e.target.valueAsNumber : 0);
  return (
    <section className="panel" aria-labelledby="lab-t" style={{ marginTop: 24 }}>
      <div className="intro-head"><h2 id="lab-t">{p.shortName} lab</h2>{touched && <button type="button" className="btn press" onClick={() => { setClub('same'); setRole('same'); setG(0); setA(0); setNt(0); }}>Back to today</button>}</div>
      <p className="small muted">Change what he does and see where his rating would land. A projection, not a forecast. Changes to his output count in full here; the real formula pulls a player with few minutes back towards the average.</p>
      <div className="lab-grid">
        <div>
          <h3>Club and playing time</h3>
          <div className="filters">
            <label className="sr" htmlFor="move-club">Club</label>
            <select id="move-club" value={clubId} onChange={(e) => setClub(e.target.value)}>
              <option value="same">Stays at {p.club.name} ({int(parts.club)})</option>
              {rumoured.length > 0 && <optgroup label="Linked with him">{rumoured.map((c: any) => <option key={c.id} value={c.id}>{c.name} ({int(c.rating)})</option>)}</optgroup>}
              {Object.entries(byLeague).map(([l, list]) => <optgroup key={l} label={l}>{list.map((c) => <option key={c.id} value={c.id}>{c.name} ({int(c.rating)})</option>)}</optgroup>)}
            </select>
            <Segmented label="How often he would play" value={role} onChange={setRole} options={[{ value: 'same', label: 'As now' }, { value: 'rotation', label: 'Rotation' }, { value: 'bench', label: 'Bench' }]} />
          </div>
        </div>
        <div>
          <h3>Goals and assists</h3>
          <div className="stat-in">
            <label>Goals per 90, change<input type="number" step={0.05} min={-1} max={2} value={g} onChange={num(setG)} /></label>
            <label>Assists per 90, change<input type="number" step={0.05} min={-1} max={2} value={a} onChange={num(setA)} /></label>
          </div>
        </div>
        <div>
          <h3>National team</h3>
          <div className="stat-in">
            <label>Minutes for his nation, change in %<input type="number" step={5} min={-100} max={100} value={nt} onChange={num(setNt)} /></label>
          </div>
          <p className="tiny faint">Choosing another national team needs each nation’s rating and whether he is already tied to {p.nation} by a competitive match. The rating service doesn’t send either yet, so for now he stays with {p.nation}.</p>
        </div>
      </div>
      <p className="small">{int(clubPart)} {club ? club.name : p.club.name} {signedPart(sel)} playing time {signedPart(parts.goals + dGoals)} goals and assists {signedPart(parts.national + dNat)} national team {signedPart(parts.absence)} absence = <b className="rating">{int(projected)}</b>, <Change v={change} fmt={signedInt} /> from today’s {int(p.rating)}.</p>
    </section>
  );
}
