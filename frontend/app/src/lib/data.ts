// The only data access. Today it reads the fictional mock world; later, the read API.
import * as mock from '@mock';
export type { Player, Book, BuyQuote, SellQuote, SearchHit, Match, Part } from '@mock';
export const getPlayer = (id: string) => mock.player(id);
export const getBook = (id: string) => mock.book(id);
export const quoteBuy = (id: string, credits: number) => mock.quote(id, 'buy', credits);
export const quoteSell = (id: string, shares: number) => mock.quote(id, 'sell', shares);
export const search = (q: string) => mock.search(q, 8).filter((h) => h.kind === 'player');
export const FEES = mock.FEES;
export const DEFAULT_PLAYER = 'tiago-mendonca';
