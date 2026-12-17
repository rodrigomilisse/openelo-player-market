package com.openelo.market.pricing;

import java.math.BigInteger;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;

import org.springframework.stereotype.Component;

import com.openelo.market.common.IAsset;
import com.openelo.market.common.Id;

@Component
final class Heat implements QuoteComponent {

	private static final Duration WINDOW = Duration.ofDays(30);

	// heat is a number in which HEAT_SCALE means 100%
	private static final long HEAT_SCALE = Curve.PRICE_UNIT;

	// at the reference market size each share minted in the window adds 0.1% of heat. Scaled by
	// reference ÷ current like the curve's slope (ADR-0023): a bigger market mints more parts of a
	// player for the same share of its money, so each part must add proportionally less heat.
	private static final long HEAT_RATE_AT_REFERENCE = Math.divideExact(Curve.PRICE_UNIT, 1000);

	private final ShareService shareService;

	private final MarketScale scale;

	private final Clock clock;

	Heat(ShareService shareService, MarketScale scale, Clock clock) {
		this.shareService = shareService;
		this.scale = scale;
		this.clock = clock;
	}

	// TODO revisit how the heat is calculated (see the pricing README)
	// Naturally: every share pays its price times its heat, out of HEAT_SCALE. A share's heat is
	// HEAT_RATE_AT_REFERENCE × reference ÷ current for each share before it (the ones minted inside the
	// window plus the ones ahead of it in the same order). With every price written as
	// (price × current), the premium is
	//   HEAT_RATE_AT_REFERENCE × reference × Σ (price × current) × (recent + i) ÷ (current² × HEAT_SCALE),
	// summed exactly and rounded up once.
	@Override
	public long walkUp(Id<IAsset> share, long shareAmount) {
		long recentShares = shareService.getMintedSince(share, currentWindowStart());
		long supply = shareService.getSupply(share);
		return premium(supply, shareAmount, recentShares, scale.factor());
	}

	static long premium(long supply, long shareAmount, long recentShares, MarketScale.Factor factor) {
		BigInteger current = BigInteger.valueOf(factor.current());
		BigInteger numerator = BigInteger.valueOf(HEAT_RATE_AT_REFERENCE).multiply(BigInteger.valueOf(factor.reference()))
				.multiply(Curve.scaledSumTimesIndex(supply, shareAmount, recentShares, factor));
		BigInteger denominator = current.multiply(current).multiply(BigInteger.valueOf(HEAT_SCALE));
		return Curve.divide(numerator, denominator, RoundingMode.CEILING);
	}

	// redeem pays the base curve only (ADR-0010 §5)
	@Override
	public long walkDown(Id<IAsset> share, long shareAmount) {
		return 0;
	}

	@Override
	public QuoteRole role() {
		return QuoteRole.REVENUE;
	}

	// the start of the window that is open now
	private Instant currentWindowStart() {
		return clock.instant().minus(WINDOW);
	}
}
