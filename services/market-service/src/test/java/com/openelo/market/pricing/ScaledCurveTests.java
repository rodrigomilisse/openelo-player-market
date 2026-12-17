package com.openelo.market.pricing;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.math.BigDecimal;
import java.math.MathContext;
import java.math.RoundingMode;

import org.junit.jupiter.api.Test;

import com.openelo.market.pricing.MarketScale.Factor;

// ADR-0023: the curve and heat scaled by the money in the market, with no database.
class ScaledCurveTests {

	private static final long REFERENCE = 10_000 * Curve.PRICE_UNIT; // one user's grant

	private final Curve curve = new Curve(null, null);

	private long mint(long from, long amount, Factor factor) {
		return curve.sumPrices(from, amount, factor, RoundingMode.CEILING);
	}

	@Test
	void atTheReferenceSizeItIsThePlainAffineCurve() {
		Factor same = new Factor(REFERENCE, REFERENCE);
		assertEquals(2_000, mint(0, 1, same), "an unheld player costs 2 credits");
		assertEquals(2_000 + 1_000 * 1_000, mint(1_000, 1, same), "each part adds 1 credit");
		long n = 50, from = 7;
		long expected = Curve.START * n + Curve.SLOPE_AT_REFERENCE * (from * n + n * (n - 1) / 2);
		assertEquals(expected, mint(from, n, same));
	}

	@Test
	void twiceTheMoneyAndTwiceThePartsGiveTheSamePrice() {
		Factor small = new Factor(REFERENCE, REFERENCE), big = new Factor(REFERENCE, 2 * REFERENCE);
		for (long supply : new long[] { 0, 10, 2_480, 99_999 }) {
			assertEquals(mint(supply, 1, small), mint(2 * supply, 1, big), "supply " + supply);
		}
		assertEquals(250_000, mint(496, 1, big), "a 250M player in a market twice the reference size");
	}

	@Test
	void theStartPriceDoesNotScale() {
		assertEquals(2_000, mint(0, 1, new Factor(REFERENCE, 37 * REFERENCE)));
		assertEquals(2_000, mint(0, 1, new Factor(REFERENCE, REFERENCE / 5)));
	}

	@Test
	void buyersRoundUpAndThePoolRoundsDown() {
		Factor thirds = new Factor(REFERENCE, 3 * REFERENCE); // 1,000 ÷ 3 units per part
		assertEquals(2_334, curve.sumPrices(1, 1, thirds, RoundingMode.CEILING));
		assertEquals(2_333, curve.sumPrices(1, 1, thirds, RoundingMode.FLOOR));
	}

	@Test
	void splittingAnOrderCostsAtMostOneUnitMore() {
		Factor odd = new Factor(REFERENCE, 7 * REFERENCE + 3);
		for (long whole = 2; whole < 40; whole++) {
			for (long first = 1; first < whole; first++) {
				long split = mint(100, first, odd) + mint(100 + first, whole - first, odd);
				long extra = split - mint(100, whole, odd);
				assertTrue(extra >= 0 && extra <= 1, whole + " split at " + first + " costs " + extra + " more");
			}
		}
	}

	@Test
	void heatClosedFormMatchesSummingShareByShare() {
		Factor factor = new Factor(REFERENCE, 3 * REFERENCE + 11);
		long supply = 321, amount = 17, recent = 40;
		BigDecimal premium = BigDecimal.ZERO;
		MathContext exact = new MathContext(60);
		BigDecimal slope = BigDecimal.valueOf(Curve.SLOPE_AT_REFERENCE * REFERENCE).divide(BigDecimal.valueOf(factor.current()), exact);
		BigDecimal heatStep = BigDecimal.valueOf(REFERENCE).divide(BigDecimal.valueOf(factor.current()), exact); // 0.1% = 1 of 1000
		for (long i = 0; i < amount; i++) {
			BigDecimal price = BigDecimal.valueOf(Curve.START).add(slope.multiply(BigDecimal.valueOf(supply + i)));
			BigDecimal heat = heatStep.multiply(BigDecimal.valueOf(recent + i)); // out of 1000
			premium = premium.add(price.multiply(heat).divide(BigDecimal.valueOf(1000), exact));
		}
		assertEquals(premium.setScale(0, RoundingMode.CEILING).longValueExact(), Heat.premium(supply, amount, recent, factor));
	}

	@Test
	void heatCostsTheSameShareInAMarketTwiceTheSize() {
		long small = Heat.premium(500, 100, 200, new Factor(REFERENCE, REFERENCE));
		long big = Heat.premium(1_000, 200, 400, new Factor(REFERENCE, 2 * REFERENCE));
		double ratio = (double) big / small;
		assertTrue(Math.abs(ratio - 2) < 0.02, "twice the parts at the same prices and heat: " + ratio);
	}

	// The whole mint cost of an order: base price, heat (nothing minted before it) and the 10% fee.
	private long orderCost(long amount, Factor factor) {
		long base = mint(0, amount, factor);
		return base + Heat.premium(0, amount, 0, factor) + Math.ceilDiv(base * 100, 1000);
	}

	@Test
	void oneUserCanPushAStarAndTheNextUserHalvesIt() {
		Factor alone = new Factor(REFERENCE, REFERENCE);
		long parts = 0;
		while (orderCost(parts + 1, alone) <= 10_000 * Curve.PRICE_UNIT) {
			parts++;
		}
		assertEquals(128, parts, "one user's 10,000 credits buy 128 parts of a fresh player");
		assertEquals(130_000, mint(parts, 1, alone), "his next part costs 130 credits: a 130M value");
		Factor two = new Factor(REFERENCE, 2 * REFERENCE);
		assertEquals(66_000, mint(parts, 1, two), "a second user joins: the slope halves, 66M, and he mints there");
	}
}
