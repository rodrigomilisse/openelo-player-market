package com.openelo.market.pricing;

import java.math.BigDecimal;
import java.math.MathContext;
import java.math.RoundingMode;

// ADR-0023: the mint price is directly proportional to a player's share of the money in the market.
//
//   price(x) = max(floor, whole × (own + x) ÷ (others + own + x))
//
// own and others are the player's money and everyone else's at the last payout, x the base credits
// minted into the player since then, whole the price of a part of a player who holds all the money.
// Only the player's own minting moves his price during the day. The parts a payment buys are the
// integral of dx ÷ price(x), so splitting an order never changes what it buys:
//
//   below the floor:  Δx ÷ floor
//   above it:         (Δx + others × ln((own + x₁) ÷ (own + x₀))) ÷ whole
//
// Everything is in ledger units. The logarithm is computed in BigDecimal with a fixed precision, so
// every server computes the same number.
public final class Proportional {

	private static final MathContext MC = new MathContext(40, RoundingMode.HALF_EVEN);

	private static final BigDecimal TWO = BigDecimal.valueOf(2);

	private static final BigDecimal LN2 = lnNearOne(TWO);

	/** One player's pricing state: his money and everyone else's (ledger units), and today's minting. */
	public record State(long own, long others, long today) {
	}

	private final long whole;

	private final long floor;

	public Proportional(long whole, long floor) {
		if (floor < 1 || floor >= whole) {
			throw new IllegalArgumentException("need 1 ≤ floor < whole, got floor " + floor + ", whole " + whole);
		}
		this.whole = whole;
		this.floor = floor;
	}

	public long whole() {
		return whole;
	}

	public long floor() {
		return floor;
	}

	/** whole × money ÷ total, rounded up: a part's price for a player holding that share of the money. */
	static long priceOf(long whole, long money, long total) {
		return BigDecimal.valueOf(whole).multiply(BigDecimal.valueOf(money)).divide(BigDecimal.valueOf(total), 0, RoundingMode.CEILING)
				.longValueExact();
	}

	/** The price of the next part, rounded up. */
	public long marginalPrice(State s) {
		long x = s.today();
		if (s.others() == 0) {
			return whole; // nobody else holds money: this player is the whole market
		}
		BigDecimal mine = BigDecimal.valueOf(s.own()).add(BigDecimal.valueOf(x));
		BigDecimal all = mine.add(BigDecimal.valueOf(s.others()));
		long proportional = BigDecimal.valueOf(whole).multiply(mine).divide(all, 0, RoundingMode.CEILING).longValueExact();
		return Math.max(floor, proportional);
	}

	/** The parts that paying the base credits from today = x₀ up to x₀ + paid buys (not rounded). */
	public BigDecimal parts(State s, long paid) {
		long x0 = s.today(), x1 = Math.addExact(x0, paid);
		if (paid == 0) {
			return BigDecimal.ZERO;
		}
		if (s.others() == 0) {
			return BigDecimal.valueOf(paid).divide(BigDecimal.valueOf(whole), MC);
		}
		// the floor holds while whole × (own + x) < floor × (others + own + x)
		BigDecimal own = BigDecimal.valueOf(s.own()), others = BigDecimal.valueOf(s.others());
		BigDecimal threshold = BigDecimal.valueOf(floor).multiply(others.add(own)).subtract(BigDecimal.valueOf(whole).multiply(own))
				.divide(BigDecimal.valueOf(whole - floor), MC);
		BigDecimal from = BigDecimal.valueOf(x0), to = BigDecimal.valueOf(x1);
		BigDecimal parts = BigDecimal.ZERO;
		if (threshold.compareTo(from) > 0) {
			BigDecimal end = threshold.min(to);
			parts = parts.add(end.subtract(from).divide(BigDecimal.valueOf(floor), MC));
			from = end;
		}
		if (to.compareTo(from) > 0) {
			BigDecimal ratio = own.add(to).divide(own.add(from), MC);
			BigDecimal above = to.subtract(from).add(others.multiply(ln(ratio), MC));
			parts = parts.add(above.divide(BigDecimal.valueOf(whole), MC));
		}
		return parts;
	}

	/** The fewest base credits that buy at least shareAmount parts from this state. */
	public long cost(State s, long shareAmount) {
		if (shareAmount == 0) {
			return 0;
		}
		BigDecimal wanted = BigDecimal.valueOf(shareAmount);
		long low = 0, high = Math.multiplyExact(shareAmount, whole); // no part costs more than whole
		while (low < high) {
			long mid = low + (high - low) / 2;
			if (parts(s, mid).compareTo(wanted) >= 0) {
				high = mid;
			} else {
				low = mid + 1;
			}
		}
		return low;
	}

	// ln(x) for x ≥ 1: take out powers of two, then 2 atanh((y − 1) ÷ (y + 1)) for y in [1, 2)
	static BigDecimal ln(BigDecimal x) {
		if (x.compareTo(BigDecimal.ONE) < 0) {
			throw new IllegalArgumentException("ln of a number below 1: " + x);
		}
		int twos = 0;
		BigDecimal y = x;
		while (y.compareTo(TWO) >= 0) {
			y = y.divide(TWO, MC);
			twos++;
		}
		return LN2.multiply(BigDecimal.valueOf(twos), MC).add(lnNearOne(y), MC);
	}

	private static BigDecimal lnNearOne(BigDecimal y) {
		BigDecimal z = y.subtract(BigDecimal.ONE).divide(y.add(BigDecimal.ONE), MC);
		BigDecimal z2 = z.multiply(z, MC), term = z, sum = BigDecimal.ZERO;
		BigDecimal epsilon = BigDecimal.ONE.movePointLeft(38);
		for (int k = 1; term.abs().compareTo(epsilon) > 0; k += 2) {
			sum = sum.add(term.divide(BigDecimal.valueOf(k), MC), MC);
			term = term.multiply(z2, MC);
		}
		return sum.multiply(TWO, MC);
	}
}
