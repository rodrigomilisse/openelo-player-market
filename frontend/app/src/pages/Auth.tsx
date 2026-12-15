import { useState, type FormEvent } from 'react';
import { Segmented, useToast } from '../components/ui';
import { WaitlistCard } from '../components/Waitlist';
import { authAvailable, signIn, signOut, signUpAccount, useSession, WORDS } from '../lib/auth';

/* Account, as on the deployed site: optional, email and password, one form with two modes. */
export function Account() {
  const session = useSession(); const toast = useToast();
  const [mode, setMode] = useState<'up' | 'in'>('up');
  const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [show, setShow] = useState(false);
  const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!email || !password) { setMsg('Enter your email and password.'); return; }
    setBusy(true); setMsg('');
    const fail = mode === 'up' ? await signUpAccount(email, password) : await signIn(email, password);
    setBusy(false);
    if (fail) { setMsg(WORDS[fail]); return; }
    setEmail(''); setPassword(''); toast(mode === 'up' ? 'Account created. Your practice account now has a sign-in.' : 'Signed in.');
  };
  return (
    <div className="page narrow auth">
      <div><h1>Account</h1>
        <p className="muted" style={{ marginTop: 6 }}>You don’t need one. Without it your practice account stays in this browser. With it you can sign in on any device and keep your credits, players and orders.</p></div>
      {!authAvailable ? (
        <section className="panel" aria-label="Account">
          <p>Accounts need the market, which isn’t connected in this preview. Your practice credits live in this browser.</p>
        </section>
      ) : session ? (
        <section className="panel" aria-label="Signed in" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <p>Signed in as <b>{session.email}</b>.</p>
          <p className="small muted">Your practice account is tied to this email. Sign out and this browser starts a new practice account; sign back in to return to this one.</p>
          <button type="button" className="btn press" style={{ alignSelf: 'flex-start' }} onClick={() => { signOut(); toast('Signed out. This browser has a new practice account.'); }}>Sign out</button>
        </section>
      ) : (
        <form className="auth-form" onSubmit={submit} noValidate>
          <Segmented full label="Create an account or sign in" value={mode} onChange={(m) => { setMode(m); setMsg(''); }} options={[{ value: 'up', label: 'Create an account' }, { value: 'in', label: 'Sign in' }]} />
          {mode === 'up' && <p className="small muted">Your current practice account, with its credits and players, gets a sign-in. Nothing is lost.</p>}
          <div className="af"><label htmlFor="ac-email">Email</label><span className="af-in"><input id="ac-email" name="email" type="email" autoComplete="email" spellCheck={false} autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} /></span></div>
          <div className="af"><label htmlFor="ac-pw">Password{mode === 'up' && <span className="small faint" style={{ fontWeight: 400 }}> At least 10 characters.</span>}</label>
            <span className="af-in"><input id="ac-pw" name="password" type={show ? 'text' : 'password'} autoComplete={mode === 'up' ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} /><button type="button" className="link small" aria-pressed={show} onClick={() => setShow((v) => !v)}>{show ? 'Hide' : 'Show'}</button></span></div>
          {msg && <p className="err small" role="alert">{msg}</p>}
          <button type="submit" className="btn primary press" disabled={busy}>{busy ? (mode === 'up' ? 'Creating your account…' : 'Signing in…') : mode === 'up' ? 'Create account' : 'Sign in'}</button>
        </form>
      )}
      {authAvailable && <WaitlistCard />}
    </div>
  );
}
