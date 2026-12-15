import { useEffect, useMemo, useState, type FormEvent } from 'react';
import * as api from '@api';
import { Segmented, Sheet } from './ui';
import { Slide } from './Slide';
import { useSession } from '../lib/auth';
import { useWallet } from '../lib/store';
import { isDemo } from '../lib/demo';

/* The interest list for the real-money launch: would you spend real money, where are you, how much, and the
   confirmation goes to the signed-in email. Shown on the Account page and once as a popup. Credits stay play money. */

const KEY = 'openelo-waitlist';
const state = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
const remember = (v: 'joined' | 'later') => { try { localStorage.setItem(KEY, v); } catch { /* private mode */ } };

const CODES = 'AD AE AF AG AL AM AO AR AT AU AZ BA BB BD BE BF BG BH BI BJ BN BO BR BS BT BW BY BZ CA CD CF CG CH CI CL CM CN CO CR CU CV CY CZ DE DJ DK DM DO DZ EC EE EG ER ES ET FI FJ FR GA GB GD GE GH GM GN GQ GR GT GW GY HK HN HR HT HU ID IE IL IN IQ IR IS IT JM JO JP KE KG KH KI KM KN KP KR KW KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MG MK ML MM MN MR MT MU MV MW MX MY MZ NA NE NG NI NL NO NP NZ OM PA PE PG PH PK PL PT PY QA RO RS RU RW SA SB SC SD SE SG SI SK SL SM SN SO SR SS ST SV SY SZ TD TG TH TJ TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VN VU WS YE ZA ZM ZW'.split(' ');
/* The amount slider is logarithmic: each stretch of the track is the same multiple, 10 to 100,000 euros, rounded to a figure a person would say. */
const LO = 10, HI = 100000;
const amountAt = (t: number) => { const raw = LO * Math.pow(HI / LO, t / 100); const unit = raw < 100 ? 5 : raw < 1000 ? 50 : raw < 10000 ? 500 : 5000; return Math.max(LO, Math.round(raw / unit) * unit); };
const euros = (n: number) => `${n.toLocaleString('en-GB')} euros${n >= HI ? ' or more' : ''}`;

function useCountries() {
  return useMemo(() => {
    const names = new Intl.DisplayNames(['en'], { type: 'region' });
    const list = CODES.map((c) => ({ code: c, name: names.of(c) || c })).sort((a, b) => a.name.localeCompare(b.name));
    // the default is the region of the browser's language (en-GB gives the United Kingdom); the reader can change it
    const region = (navigator.languages?.[0] || navigator.language || '').split('-')[1]?.toUpperCase();
    return { list, region: CODES.includes(region || '') ? region! : '' };
  }, []);
}

function Form({ source, onDone }: { source: string; onDone?: () => void }) {
  const session = useSession(); const { list, region } = useCountries();
  const [spend, setSpend] = useState<'yes' | 'maybe' | 'no'>('yes');
  const [country, setCountry] = useState(region); const [step, setStep] = useState(50); const [email, setEmail] = useState(session?.email || ''); const [edited, setEdited] = useState(false);
  useEffect(() => { if (!edited && session?.email) setEmail(session.email); }, [session?.email, edited]);
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(''); const [done, setDone] = useState<string | null>(null);
  const where = list.find((c) => c.code === country)?.name || '';
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!where) { setMsg('Choose your country.'); return; }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email.trim())) { setMsg('Enter a real email address.'); return; }
    setBusy(true); setMsg('');
    try {
      await api.joinWaitlist({ email: email.trim(), country: where, wouldSpend: spend, amount: spend === 'no' ? undefined : amountAt(step), source });
      remember('joined'); setDone(email.trim());
    } catch (err: any) {
      setMsg(err?.status === 422 ? 'Check your email and country and try again.' : 'We could not save that. Try again in a moment.');
    }
    setBusy(false);
  };
  if (done) return (
    <div className="auth-form" role="status">
      <p><b>You are on the list.</b></p>
      <p className="small muted">We will write to {done} once, when the real-money market opens in {where}. Until then everything here stays on play credits.</p>
      {onDone && <button type="button" className="btn press" style={{ alignSelf: 'flex-start' }} onClick={onDone}>Close</button>}
    </div>
  );
  return (
    <form className="auth-form" onSubmit={submit} noValidate>
      <div className="af"><span id={`wl-${source}-q`} style={{ fontSize: 14, fontWeight: 500 }}>Would you spend real money on this?</span>
        <Segmented full label="Would you spend real money" value={spend} onChange={setSpend} options={[{ value: 'yes', label: 'Yes' }, { value: 'maybe', label: 'Maybe' }, { value: 'no', label: 'No' }]} /></div>
      {spend !== 'no' && <Slide label="About how much" value={step} min={0} max={100} step={1} onChange={setStep} fmt={(v) => euros(amountAt(v))} hint="A rough figure in total. Nothing is charged." />}
      <div className="af"><label htmlFor={`wl-${source}-c`}>Where are you based</label>
        <span className="af-in"><select id={`wl-${source}-c`} value={country} onChange={(e) => setCountry(e.target.value)} style={{ flex: 1, minWidth: 0, border: 0, background: 'transparent', padding: '11px 0', fontSize: 16, color: 'inherit', outline: 'none' }}>
          <option value="">Choose your country</option>{list.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select></span></div>
      <div className="af"><label htmlFor={`wl-${source}-e`}>Email for the confirmation{session && <span className="small faint" style={{ fontWeight: 400 }}> Your account email, change it if you like.</span>}</label>
        <span className="af-in"><input id={`wl-${source}-e`} type="email" autoComplete="email" spellCheck={false} autoCapitalize="none" value={email} onChange={(e) => { setEmail(e.target.value); setEdited(true); }} /></span></div>
      {msg && <p className="err small" role="alert">{msg}</p>}
      <button type="submit" className="btn primary press" disabled={busy}>{busy ? 'Saving…' : 'Put me on the list'}</button>
      <p className="tiny faint">We keep your email, country and answers to decide where to launch, and write to you once when it opens. Credits today are play money with no value.</p>
    </form>
  );
}

/* On the Account page. */
export function WaitlistCard() {
  return (
    <section className="panel" aria-label="Real-money launch" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div><h2 style={{ fontSize: 20 }}>Real-money launch</h2>
        <p className="small muted" style={{ marginTop: 4 }}>The market here uses play credits. Tell us if you would use real money, and where, and we will write when it opens in your country.</p></div>
      <Form source="account" />
    </section>
  );
}

/* Once per browser, after the reader holds a player: a popup they can dismiss. */
export function WaitlistPopup({ page }: { page: string }) {
  const w = useWallet(); const [open, setOpen] = useState(false);
  const holds = Object.values(w.positions).some((p) => p.shares > 0);
  useEffect(() => {
    if (page !== 'portfolio' || !holds || isDemo() || state() || !api.getAuth().available) return;
    const t = setTimeout(() => setOpen(true), 4000); return () => clearTimeout(t);
  }, [page, holds]);
  const close = () => { setOpen(false); if (!state()) remember('later'); };
  return <Sheet open={open} onClose={close} title="Would you use real money?"><div style={{ padding: '4px 0 12px' }}><Form source="popup" onDone={close} /></div></Sheet>;
}
