// Money is kept in whole hundredths of a credit (integers) and formatted by integer division
// and remainder, never by float arithmetic. Mock quotes arrive as floats; toCents rounds once at the edge.
export const MINUS = '−';
export const toCents = (credits: number): number => Math.round(credits * 100);

const group = (n: number): string => n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');

export function money(cents: number): string {
  const sign = cents < 0 ? MINUS : '';
  const abs = Math.abs(Math.trunc(cents));
  return `${sign}${group(Math.floor(abs / 100))}.${String(abs % 100).padStart(2, '0')}`;
}
export const signedMoney = (cents: number): string => (cents > 0 ? `+${money(cents)}` : money(cents));

export const int = (n: number): string => (n < 0 ? MINUS : '') + group(Math.abs(Math.round(n)));
export const signedInt = (n: number): string => (n > 0 ? `+${int(n)}` : n === 0 ? '0' : int(n));

export function shares(n: number): string { return `${int(n)} ${Math.abs(n) === 1 ? 'share' : 'shares'}`; }

const DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const DATE_Y = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
export const day = (iso: string): string => DATE.format(new Date(`${iso}T00:00:00Z`));
export const dayYear = (iso: string): string => DATE_Y.format(new Date(`${iso}T00:00:00Z`));
export const month = (iso: string): string => new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));

export const tone = (n: number): 'up' | 'down' | 'flat' => (n > 0 ? 'up' : n < 0 ? 'down' : 'flat');
export const arrow = (n: number): string => (n > 0 ? '↑' : n < 0 ? '↓' : '');

export const credits = (n: number): string => money(toCents(n));
/* Market value (ADR-0023): a player's share of the money in the market × its fixed total, short: 2.5M, 210M, 1.2B. */
const COMPACT = new Intl.NumberFormat('en-GB', { notation: 'compact', maximumFractionDigits: 1 });
/* What a share pays in a year (its daily payout × 365, at today's figures) as a percentage of what one costs to buy now
   (the cheaper of a fan's ask and a new share). */
const PCT = new Intl.NumberFormat('en-GB', { maximumSignificantDigits: 3 });
export const payYield = (payoutDay: number | null | undefined, buyPrice: number | null | undefined): number | null =>
  payoutDay != null && buyPrice != null && buyPrice > 0 && Number.isFinite(buyPrice) ? (payoutDay * 365 / buyPrice) * 100 : null;
export const pctYear = (v: number | null): string => (v == null ? '\u2013' : `${PCT.format(v)}%`);
export const buyPriceOf = (b: any): number => b?.buyPrice ?? Math.min(b?.asks?.[0]?.price ?? Infinity, b?.newShare ?? Infinity, b?.price ?? Infinity);
export const marketValue = (n: number | null | undefined): string => (n == null ? '\u2013' : COMPACT.format(n));
export const signedCredits = (n: number): string => signedMoney(toCents(n));
export const ordinal = (n: number): string => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return `${int(n)}${s[(v - 20) % 10] || s[v] || s[0]}`; };
const TIME = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });
export const stamp = (ms: number): string => `${TIME.format(new Date(ms))} UTC`;
