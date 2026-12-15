// Optional sign-in with an email and a password. It lives on market-service (the site's api.js talks to /api/auth/*):
// without an account the practice account is remembered in this browser; signing up gives it a sign-in so its
// credits and players stay; signing out starts a fresh practice account; signing back in returns to yours.
import { useSyncExternalStore } from 'react';
import * as api from '@api';
import { refreshWallet } from './store';

export interface Session { email: string }
const read = (): Session | null => { const a = api.getAuth(); return a.signedIn && a.email ? { email: a.email } : null; };
let session = read();
export const authAvailable = api.getAuth().available;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
export const useSession = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => session);

/* The messages, keyed by the backend's status. */
export const WORDS = { 0: 'Something went wrong. Try again in a moment.', 401: 'Wrong email or password.', 409: 'That email already has an account. Sign in instead.', 422: 'Use a real email and a password of at least 10 characters.', 429: 'Too many tries. Wait a few minutes and try again.' } as const;
export type Fail = keyof typeof WORDS;

async function run(f: () => Promise<unknown>): Promise<Fail | null> {
  try { await f(); } catch (e: any) { return (e?.status in WORDS ? e.status : 0) as Fail; }
  session = read();
  refreshWallet(); emit(); return null;
}
export const signUpAccount = (email: string, password: string) => run(() => api.signUpAccount(email.trim(), password));
export const signIn = (email: string, password: string) => run(() => api.signIn(email.trim(), password));
export const signOut = () => run(() => api.signOut());
