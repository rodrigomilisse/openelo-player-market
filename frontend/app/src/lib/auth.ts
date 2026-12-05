// Optional sign-in with an email and a password, as on the deployed site (beta-launch, account.html):
// without an account the practice account stays in this browser; creating one gives that practice account
// a sign-in, so its credits and players stay; signing out starts a fresh practice account; signing back in
// returns to yours. There, accounts live on market-service (POST auth/signup, auth/login). In this preview
// they live in this browser, with passwords kept only as salted SHA-256 hashes.
import { useSyncExternalStore } from 'react';
import { attachPracticeTo, freshPractice, switchWallet } from './store';

export interface Session { email: string }
interface Account { email: string; salt: string; hash: string }
const USERS = 'openelo-app-accounts', SESSION = 'openelo-app-session';
const read = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : d; } catch { return d; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage blocked */ } };

let accounts: Record<string, Account> = read(USERS, {});
let session: Session | null = (() => { const e = read<string | null>(SESSION, null); return e && accounts[e] ? { email: accounts[e].email } : null; })();
switchWallet(session?.email ?? null);
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
export const useSession = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => session);

async function digest(salt: string, password: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}:${password}`));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
const norm = (email: string) => email.trim().toLowerCase();
const begin = (email: string) => { session = { email }; write(SESSION, norm(email)); emit(); };

/* The deployed page's messages, keyed like the backend's answers. */
export const WORDS = { 401: 'Wrong email or password.', 409: 'That email already has an account. Sign in instead.', 422: 'Use a real email and a password of at least 10 characters.' } as const;
export type Fail = keyof typeof WORDS;

export async function signUpAccount(email: string, password: string): Promise<Fail | null> {
  if (!/^\S+@\S+\.\S+$/.test(email.trim()) || password.length < 10) return 422;
  if (accounts[norm(email)]) return 409;
  const salt = crypto.getRandomValues(new Uint32Array(4)).join('-');
  accounts = { ...accounts, [norm(email)]: { email: email.trim(), salt, hash: await digest(salt, password) } }; write(USERS, accounts);
  attachPracticeTo(email);   // the practice account you already have gets the sign-in
  begin(email.trim()); return null;
}
export async function signIn(email: string, password: string): Promise<Fail | null> {
  const a = accounts[norm(email)];
  if (!a || (await digest(a.salt, password)) !== a.hash) return 401;
  switchWallet(a.email); begin(a.email); return null;
}
export function signOut() { session = null; try { localStorage.removeItem(SESSION); } catch { /* blocked */ } freshPractice(); emit(); }
