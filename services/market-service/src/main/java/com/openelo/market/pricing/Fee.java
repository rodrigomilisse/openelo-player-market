package com.openelo.market.pricing;

import org.springframework.stereotype.Component;

import com.openelo.market.common.IAsset;
import com.openelo.market.common.Id;

@Component
final class Fee implements QuoteComponent {

	// the fee is an integer out of FEE_SCALE, rounded up (ADR-0023: base costs are no longer
	// multiples of the price unit)
	private static final long FEE_SCALE = Curve.PRICE_UNIT;

	// 10% of the scale, written as a division of the price unit so the rate stays an integer
	private static final long FEE_RATE = Math.divideExact(Curve.PRICE_UNIT, 10);

	private final Curve curve;

	Fee(Curve curve) {
		this.curve = curve;
	}

	// Naturally: the base curve cost of the order times FEE_RATE out of FEE_SCALE.
	@Override
	public long walkUp(Id<IAsset> share, long shareAmount) {
		long baseCost = curve.walkUp(share, shareAmount);
		long scaledFee = Math.multiplyExact(baseCost, FEE_RATE);
		return Math.ceilDiv(scaledFee, FEE_SCALE);
	}

	// no fee on redeem (ADR-0010 §6)
	@Override
	public long walkDown(Id<IAsset> share, long shareAmount) {
		return 0;
	}

	@Override
	public QuoteRole role() {
		return QuoteRole.REVENUE;
	}
}
