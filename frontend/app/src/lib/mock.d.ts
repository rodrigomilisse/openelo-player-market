// Types for the fictional mock world in frontend/web/site/mock.js (aliased as '@mock').
export interface Part { key: string; value: number; label: string; explain: string }
export interface Match { date: string; opponent: string; home: boolean; goalsFor: number; goalsAgainst: number; started: boolean; minutes: number; goals: number; assists: number; change: number; rating: number; clubRating: number }
export interface Player {
  id: string; name: string; shortName: string; mock: true; position: string; age: number; nation: string; rating: number; asOf: string;
  club: { id: string; name: string; rating: number; league: { id: string; name: string } };
  rank: { world: number; worldOf: number; position: number; positionOf: number; club: number; clubOf: number };
  change: { lastMatch: number; season: number };
  parts: Part[]; history: { date: string; rating: number; clubRating: number }[]; matches: Match[];
  price: { date: string; price: number }[];
}
export interface Level { price: number; shares: number }
export interface Book { price: number; week: number; season: number; newShare: number; payoutDay: number; heldShares: number; holders: number; asks: Level[]; bids: Level[] }
export interface Fill { from: 'fans' | 'new'; shares: number; price: number }
export interface BuyQuote { side: 'buy'; shares: number; spent: number; fees: number; average: number; fills: Fill[]; payoutDay: number }
export interface SellQuote { side: 'sell'; shares: number; unsold: number; received: number; fees: number; average: number; fills: Fill[]; payoutDay: number }
export interface SearchHit { kind: 'player' | 'club'; id: string; name: string; detail: string; rating: number }
export function player(id: string): Player | null;
export function book(id: string): Book | null;
export function quote(id: string, side: 'buy', amount: number): BuyQuote | null;
export function quote(id: string, side: 'sell', amount: number): SellQuote | null;
export function search(query: string, limit?: number): SearchHit[];
export const FEES: { taker: number; mint: number };
