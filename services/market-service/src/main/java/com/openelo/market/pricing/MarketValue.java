package com.openelo.market.pricing;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

// ADR-0023: how part prices turn into the values shown, and the two prices the curve is built from.
//
// The whole market is worth TOTAL_VALUE. A part of a player who holds all the money costs WHOLE_PRICE,
// so a player's shown value is his part price × (TOTAL_VALUE ÷ WHOLE_PRICE). A player nobody backs
// shows FLOOR_VALUE: his part price never falls below FLOOR_VALUE ÷ that ratio.
@Configuration
public class MarketValue {

	/**
	 * A part of a player who holds all the money: 100 credits (ledger units), so one user's 10,000-credit
	 * grant buys 100 parts of the whole market and can be split across many players.
	 */
	public static final long WHOLE_PRICE = Math.multiplyExact(100, Curve.PRICE_UNIT);

	private final long totalValue;

	private final long floorValue;

	MarketValue(@Value("${openelo.market.total-value:80000000000}") long totalValue,
			@Value("${openelo.market.floor-value:2400000}") long floorValue) {
		if (totalValue % WHOLE_PRICE != 0) {
			throw new IllegalArgumentException("openelo.market.total-value must be a multiple of " + WHOLE_PRICE);
		}
		this.totalValue = totalValue;
		this.floorValue = floorValue;
	}

	/** Shown value of one ledger unit of part price. */
	public long valuePerUnit() {
		return totalValue / WHOLE_PRICE;
	}

	public long totalValue() {
		return totalValue;
	}

	/** The shown value of a player whose cheapest resting sell is this part price. */
	public long value(long partPrice) {
		return Math.multiplyExact(partPrice, valuePerUnit());
	}

	@Bean
	Proportional proportional() {
		long floor = Math.max(1, Math.ceilDiv(floorValue, valuePerUnit()));
		return new Proportional(WHOLE_PRICE, floor);
	}
}
