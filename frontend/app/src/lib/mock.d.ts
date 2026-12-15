// The fictional mock world in frontend/web/site/mock.js (aliased as '@mock'). Shapes follow the site's data contract.
/* eslint-disable @typescript-eslint/no-explicit-any */
export function player(id: string): any;
export function club(id: string): any;
export function rankings(): any;
export function clubs(): any[];
export function leagues(): any;
export function week(): any;
export function search(query: string, limit?: number): any[];
export function market(): any;
export function book(id: string): any;
export function quote(id: string, side: 'buy' | 'sell', amount: number): any;
export interface PayoutParams { balance?: number; drain?: number; shift?: number }
export function pool(extraWeight?: number, o?: PayoutParams): any;
/** The weight formula paid by: base^(rating ÷ divisor); `times` is base in words. */
export function weightRule(): { base: number; divisor: number; times: string };
export function projection(positions: Record<string, { shares: number; shift?: number; ghost?: { name: string; rating: number } }>, o?: PayoutParams): any;
export const GOAL_PTS: number, ASSIST_PTS: number, NT_PTS: number;
export const SELECTION: Record<string, number | null>;
export function statShift(s: { g: number; a: number; nt: number }): number;
export function ghostRating(g: { club: number; selection: number; g: number; a: number; nt: number }): number;
export const FEES: { taker: number; mint: number };

export const STAT_MAX: { g: number; a: number; nt: number };
export const MAX_SHIFT: number;
export function scaleStats(s: { g: number; a: number; nt: number }, target: number): { g: number; a: number; nt: number };
