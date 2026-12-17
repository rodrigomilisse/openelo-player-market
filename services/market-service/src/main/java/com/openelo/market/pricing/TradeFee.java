package com.openelo.market.pricing;

import org.springframework.stereotype.Component;

@Component
final class TradeFee {

	private static final long FEE_SCALE = Curve.PRICE_UNIT;

	// 5% of the scale, written as a division of the price unit so the rate stays an integer
	private static final long FEE_RATE = Math.divideExact(Curve.PRICE_UNIT, 20);

	// ADR-0023: any whole ledger unit is a valid limit price. Part prices span 1 : 40,000 between a
	// player nobody backs and one who holds the whole market, so the book needs the finest step; the fee
	// is rounded up instead of the price being forced onto a step that keeps it whole.
	static final long TICK = 1;

	long of(long tradeValue) {
		long scaledFee = Math.multiplyExact(tradeValue, FEE_RATE);
		return Math.ceilDiv(scaledFee, FEE_SCALE);
	}
}
