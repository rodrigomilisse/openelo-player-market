package com.openelo.market.pricing;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.math.BigDecimal;

import org.junit.jupiter.api.Test;

import com.openelo.market.pricing.Proportional.State;

// ADR-0023: the mint price proportional to the money in a player, with no database.
class ProportionalTests {

	private static final long WHOLE = 320_000, FLOOR = 10; // 320 credits, 0.01 credits

	private final Proportional p = new Proportional(WHOLE, FLOOR);

	private final MarketValue values = new MarketValue(80_000_000_000L);

	@Test
	void theConstantsMatchTheShownValues() {
		assertEquals(250_000, values.valuePerUnit(), "a ledger unit of part price shows as 250k");
		assertEquals(FLOOR, values.proportional().floor(), "a player nobody backs costs 0.01 credits");
		assertEquals(2_500_000, values.value(FLOOR), "and shows 2.5M");
		assertEquals(80_000_000_000L, values.value(WHOLE), "a part of the whole market shows the whole market");
	}

	@Test
	void aPlayerAloneInTheMarketIsTheWholeMarket() {
		State alone = new State(0, 0, 0);
		assertEquals(WHOLE, p.marginalPrice(alone));
		assertEquals(10_240_000, p.cost(alone, 32), "32 parts of him cost 10,240 credits");
	}

	@Test
	void thePriceIsDirectlyProportionalToTheShareOfMoney() {
		long market = 1_000_000_000;
		assertEquals(WHOLE / 100, p.marginalPrice(new State(market / 100, market - market / 100, 0)), "1% of the money");
		assertEquals(WHOLE / 4, p.marginalPrice(new State(market / 4, market - market / 4, 0)), "25%");
		assertEquals(800_000_000, values.value(p.marginalPrice(new State(market / 100, market - market / 100, 0))),
				"1% of an 80B market shows 800M");
	}

	@Test
	void aPlayerNobodyBacksSitsOnTheFloor() {
		assertEquals(FLOOR, p.marginalPrice(new State(0, 1_000_000_000, 0)));
	}

	@Test
	void mintingIntoAPlayerMovesOnlyHisShare() {
		long others = 1_000_000_000;
		assertEquals(WHOLE / 2, p.marginalPrice(new State(0, others, others)), "matching everyone else: half the market");
	}

	@Test
	void partsAreTheIntegralOfOneOverThePrice() {
		State s = new State(5_000_000, 200_000_000, 1_000_000);
		long paid = 30_000_000;
		double sum = 0, step = 1_000;
		for (double x = 0; x < paid; x += step) {
			double mine = s.own() + s.today() + x + step / 2;
			double price = Math.max(FLOOR, WHOLE * mine / (mine + s.others()));
			sum += step / price;
		}
		double exact = p.parts(s, paid).doubleValue();
		assertTrue(Math.abs(exact - sum) / sum < 1e-6, exact + " against a summed " + sum);
	}

	@Test
	void theFloorPartIsCounted() {
		State unbacked = new State(0, 1_000_000_000, 0);
		assertEquals(0, new BigDecimal(9).compareTo(p.parts(unbacked, 90)), "90 units at the floor of 10 buy 9 parts");
	}

	@Test
	void splittingAnOrderCostsAboutTheSame() {
		State start = new State(7_000_000, 300_000_000, 0);
		for (long whole = 2; whole < 60; whole += 7) {
			for (long first = 1; first < whole; first += 3) {
				long a = p.cost(start, first);
				long b = p.cost(new State(start.own(), start.others(), a), whole - first);
				long together = p.cost(start, whole);
				assertTrue(Math.abs(a + b - together) <= 2, whole + " split at " + first + ": " + (a + b) + " against " + together);
			}
		}
	}

	@Test
	void theLogarithmIsRight() {
		for (double x : new double[] { 1, 1.5, 2, 3.75, 1234.5, 9.87e9 }) {
			assertEquals(Math.log(x), Proportional.ln(BigDecimal.valueOf(x)).doubleValue(), 1e-12, "ln " + x);
		}
	}

	@Test
	void heatGrowsWithTheShareOfTheMarketMinted() {
		assertEquals(0, Heat.premium(0, 0, 1_000_000));
		// 5% of the market minted into one player in a single order: heat rises 0 → 1%, the order pays 0.5%
		long market = 1_000_000_000, paid = 50_000_000;
		assertEquals(250_000, Heat.premium(paid, 0, market), "0.5% of 50,000 credits");
	}
}
