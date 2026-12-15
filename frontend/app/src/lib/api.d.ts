// The site's data layer (frontend/web/site/api.js, aliased as '@api'): real ratings and market when the backends are configured.
/* eslint-disable @typescript-eslint/no-explicit-any */
export const supportsInactive: boolean;
export const marketBackend: boolean;
export const dataSource: string;
export function getPlayer(id: string): Promise<any>;
export function getClub(id: string): Promise<any>;
export function getRankings(o?: { inactive?: boolean }): Promise<any>;
export function getClubs(): Promise<any[]>;
export function getLeagues(): Promise<any>;
export function getWeek(): Promise<any>;
export function search(query: string, limit?: number): Promise<any[]>;
export function getMarket(): Promise<any>;
export function getBook(id: string): Promise<any>;
export function getQuote(id: string, side: 'buy' | 'sell', amount: number): Promise<any>;
export const FEES: { taker: number; mint: number };
export function wallet(): any;
export function resetPractice(): Promise<any>;
export function recordTrade(id: string, name: string, quote: any): Promise<any>;
export function toggleWatch(id: string): boolean;
export function placeOrder(order: any): Promise<any[]>;
export function cancelOrder(id: string): Promise<void>;
export function checkOrders(): Promise<any[]>;
export function getAuth(): { available: boolean; signedIn: boolean; email: string | null };
export function signUpAccount(email: string, password: string): Promise<any>;
export function signIn(email: string, password: string): Promise<any>;
export function signOut(): Promise<any>;
export function joinWaitlist(entry: { email?: string; country: string; wouldSpend: 'yes' | 'maybe' | 'no'; amount?: number; source?: string }): Promise<any>;
