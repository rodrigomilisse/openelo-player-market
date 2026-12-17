package com.openelo.market.pricing;

import java.math.BigDecimal;
import java.math.BigInteger;
import java.math.RoundingMode;

import org.springframework.stereotype.Component;

import com.openelo.market.common.IAsset;
import com.openelo.market.common.Id;

// ADR-0023: one affine curve for every player, its slope scaled by the money in the market.
// price(position) = START + SLOPE_AT_REFERENCE × reference ÷ current × position
// where reference ÷ current comes from MarketScale. The slope is a fraction, so a whole order is
// summed exactly and rounded once: up when the buyer pays, down when the pool pays.
@Component
final class Curve implements QuoteComponent {

	// credits are stored in units this fine
	static final long PRICE_UNIT = 1000;

	// the price of a player nobody holds: 2 credits, shown as a 2M value (ADR-0023, placeholder)
	static final long START = Math.multiplyExact(2, PRICE_UNIT);

	// at the reference market size each part raises the price by 0.1 credit (ADR-0023, placeholder)
	static final long SLOPE_AT_REFERENCE = Math.divideExact(PRICE_UNIT, 10);

	private final ShareService shareService;

	private final MarketScale scale;

	Curve(ShareService shareService, MarketScale scale) {
		this.shareService = shareService;
		this.scale = scale;
	}

	@Override
	public QuoteRole role() {
		return QuoteRole.BACKING;
	}

	// Naturally: price(supply) + price(supply + 1) + … for shareAmount shares, rounded up.
	@Override
	public long walkUp(Id<IAsset> share, long shareAmount) {
		long supply = shareService.getSupply(share);
		return sumPrices(supply, shareAmount, scale.factor(), RoundingMode.CEILING);
	}

	// Naturally: price(supply − 1) + price(supply − 2) + … for shareAmount shares, the same prices a
	// walk up from (supply − shareAmount) adds, rounded down.
	@Override
	public long walkDown(Id<IAsset> share, long shareAmount) {
		long supply = shareService.getSupply(share);
		long lowestPosition = Math.subtractExact(supply, shareAmount);
		return sumPrices(lowestPosition, shareAmount, scale.factor(), RoundingMode.FLOOR);
	}

	// The base price of the next share minted, before heat and fee, rounded up.
	long marginalPrice(Id<IAsset> share) {
		return sumPrices(shareService.getSupply(share), 1, scale.factor(), RoundingMode.CEILING);
	}

	long sumPrices(long from, long shareAmount, MarketScale.Factor factor, RoundingMode rounding) {
		return divide(scaledSum(from, shareAmount, factor), BigInteger.valueOf(factor.current()), rounding);
	}

	// numerator ÷ denominator as a whole number of ledger units, rounded as asked
	static long divide(BigInteger numerator, BigInteger denominator, RoundingMode rounding) {
		return new BigDecimal(numerator).divide(new BigDecimal(denominator), 0, rounding).longValueExact();
	}

	// Naturally: Σ price(from + i) × current, for i from 0 to shareAmount − 1. Multiplying every price
	// by current makes each term an integer: START × current + SLOPE_AT_REFERENCE × reference × position.
	static BigInteger scaledSum(long from, long shareAmount, MarketScale.Factor factor) {
		BigInteger n = BigInteger.valueOf(shareAmount);
		BigInteger positions = BigInteger.valueOf(from).multiply(n).add(Series.ofIndices(shareAmount));
		return startTimesCurrent(factor).multiply(n).add(slopeTimesReference(factor).multiply(positions));
	}

	// Naturally: Σ price(from + i) × current × (first + i), for i from 0 to shareAmount − 1. Heat uses it:
	// a share's heat grows by the same step for every share minted before it.
	static BigInteger scaledSumTimesIndex(long from, long shareAmount, long first, MarketScale.Factor factor) {
		BigInteger n = BigInteger.valueOf(shareAmount);
		BigInteger f = BigInteger.valueOf(first), s = BigInteger.valueOf(from);
		BigInteger i1 = Series.ofIndices(shareAmount), i2 = Series.ofSquaredIndices(shareAmount);
		// Σ (first + i) = first × n + Σ i
		BigInteger startPart = startTimesCurrent(factor).multiply(f.multiply(n).add(i1));
		// Σ (from + i)(first + i) = from × first × n + (from + first) × Σ i + Σ i²
		BigInteger positionPart = s.multiply(f).multiply(n).add(s.add(f).multiply(i1)).add(i2);
		return startPart.add(slopeTimesReference(factor).multiply(positionPart));
	}

	private static BigInteger startTimesCurrent(MarketScale.Factor factor) {
		return BigInteger.valueOf(START).multiply(BigInteger.valueOf(factor.current()));
	}

	private static BigInteger slopeTimesReference(MarketScale.Factor factor) {
		return BigInteger.valueOf(SLOPE_AT_REFERENCE).multiply(BigInteger.valueOf(factor.reference()));
	}

	private static final class Series {

		private Series() {
		}

		// Naturally: 0 + 1 + … + (count − 1).
		static BigInteger ofIndices(long count) {
			BigInteger c = BigInteger.valueOf(count);
			return c.multiply(c.subtract(BigInteger.ONE)).shiftRight(1);
		}

		// Naturally: 0² + 1² + … + (count − 1)².
		static BigInteger ofSquaredIndices(long count) {
			BigInteger c = BigInteger.valueOf(count);
			BigInteger last = c.subtract(BigInteger.ONE);
			return last.multiply(c).multiply(c.shiftLeft(1).subtract(BigInteger.ONE)).divide(BigInteger.valueOf(6));
		}
	}
}
