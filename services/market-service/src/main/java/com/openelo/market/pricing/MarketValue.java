package com.openelo.market.pricing;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

// ADR-0023: how part prices turn into the values shown, and the two prices the curve is built from.
//
// The whole market is worth TOTAL_VALUE. A part of a player who holds all the money costs WHOLE_PRICE,
// so a player's shown value is his part price × (TOTAL_VALUE ÷ WHOLE_PRICE). A player nobody backs
// costs FLOOR_PRICE a part, 0.01 credits, and shows FLOOR_PRICE × that ratio.
@Configuration
public class MarketValue {

	/**
	 * A part of a player who holds all the money: 320 credits (ledger units). The size of a part is
	 * chosen so that the floor is 0.01 credits and an 80B market shows 2.5M for a player nobody backs.
	 */
	public static final long WHOLE_PRICE = Math.multiplyExact(320, Curve.PRICE_UNIT);

	/** The cheapest part: 0.01 credits. */
	public static final long FLOOR_PRICE = Curve.PRICE_UNIT / 100;

	private final long totalValue;

	MarketValue(@Value("${openelo.market.total-value:80000000000}") long totalValue) {
		if (totalValue % WHOLE_PRICE != 0) {
			throw new IllegalArgumentException("openelo.market.total-value must be a multiple of " + WHOLE_PRICE);
		}
		this.totalValue = totalValue;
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
		return new Proportional(WHOLE_PRICE, FLOOR_PRICE);
	}
}
