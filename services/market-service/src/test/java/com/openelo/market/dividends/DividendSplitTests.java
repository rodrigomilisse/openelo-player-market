package com.openelo.market.dividends;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.Test;

import com.openelo.market.dividends.DividendService.Holding;
import com.openelo.market.dividends.DividendService.Rated;

// The split of one day's payout, with no database: weights, inactive players, rounding.
class DividendSplitTests {

	private final DividendService service = new DividendService(null, null, null, null, null, "http://none", 0.0035, 128, null);

	private static Holding held(String player, long shares) {
		return new Holding(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), player, shares);
	}

	@Test
	void ninetySixRatingPointsDoubleAShare() {
		Holding low = held("low", 1), high = held("high", 1);
		var plan = service.split(1_000_000, 3_000, List.of(low, high),
				Map.of("low", new Rated(1500, true), "high", new Rated(1628, true)));
		assertEquals(1_000, plan.amounts().get(low), "the weaker player earns a third");
		assertEquals(2_000, plan.amounts().get(high), "128 points up earns twice as much per share");
	}

	@Test
	void sharesCountAndInactivePlayersEarnNothing() {
		Holding two = held("a", 2), one = held("a", 1), gone = held("retired", 50);
		var plan = service.split(1_000_000, 900, List.of(two, one, gone),
				Map.of("a", new Rated(1500, true), "retired", new Rated(2000, false)));
		assertEquals(600, plan.amounts().get(two));
		assertEquals(300, plan.amounts().get(one));
		assertTrue(!plan.amounts().containsKey(gone), "no match in a year: no dividend, whatever the rating");
	}

	@Test
	void roundingNeverPaysMoreThanThePayout() {
		List<Holding> all = List.of(held("a", 1), held("a", 1), held("a", 1));
		var plan = service.split(1_000, 100, all, Map.of("a", new Rated(1500, true)));
		long paid = plan.amounts().values().stream().mapToLong(Long::longValue).sum();
		assertEquals(99, paid, "100 split three ways: 33 each, the remainder stays in the pool");
	}

	@Test
	void nothingHeldOrNothingActiveMeansNoPayout() {
		assertTrue(service.split(1_000, 100, List.of(), Map.of()).amounts().isEmpty());
		assertTrue(service.split(1_000, 100, List.of(held("x", 5)), Map.of("x", new Rated(1500, false))).amounts().isEmpty());
	}
}
