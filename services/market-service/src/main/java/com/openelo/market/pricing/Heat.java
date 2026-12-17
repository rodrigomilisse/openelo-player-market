package com.openelo.market.pricing;

import java.math.BigInteger;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;

import org.springframework.stereotype.Component;

import com.openelo.market.common.IAsset;
import com.openelo.market.common.Id;

// ADR-0023: heat in money terms. A player's heat is HEAT_K × (base credits minted into him in the last
// 30 days ÷ the money in the market), and it builds credit by credit within an order, so the premium of
// an order paying Δ base credits on top of R already minted in the window is
//   HEAT_K × (2 R Δ + Δ²) ÷ (2 D)
// with D the money in the market once the order is in (at least one whole part's price). Counting the
// order in D keeps a small market from being all heat; it also means splitting an order can only cost
// more, never less. Rounded up.
@Component
final class Heat implements QuoteComponent {

	private static final Duration WINDOW = Duration.ofDays(30);

	// minting 5% of the market's money into a player within the window adds 1% heat (placeholder)
	private static final long HEAT_K_NUMERATOR = 1;

	private static final long HEAT_K_DENOMINATOR = 5;

	private final MarketMoney money;

	private final Curve curve;

	private final Clock clock;

	Heat(MarketMoney money, Curve curve, Clock clock) {
		this.money = money;
		this.curve = curve;
		this.clock = clock;
	}

	@Override
	public long walkUp(Id<IAsset> share, long shareAmount) {
		long paid = curve.walkUp(share, shareAmount);
		long recent = money.mintedSince(share.value(), clock.instant().minus(WINDOW));
		Proportional.State s = money.state(share);
		long before = Math.addExact(Math.addExact(s.own(), s.others()), s.today());
		long market = Math.max(Math.addExact(before, paid), MarketValue.WHOLE_PRICE);
		return premium(paid, recent, market);
	}

	static long premium(long paid, long recent, long market) {
		BigInteger d = BigInteger.valueOf(paid);
		BigInteger numerator = BigInteger.valueOf(HEAT_K_NUMERATOR)
				.multiply(BigInteger.TWO.multiply(BigInteger.valueOf(recent)).multiply(d).add(d.multiply(d)));
		BigInteger denominator = BigInteger.valueOf(HEAT_K_DENOMINATOR).multiply(BigInteger.TWO).multiply(BigInteger.valueOf(market));
		BigInteger[] qr = numerator.divideAndRemainder(denominator);
		return qr[0].add(qr[1].signum() > 0 ? BigInteger.ONE : BigInteger.ZERO).longValueExact();
	}

	// no redemption (ADR-0021)
	@Override
	public long walkDown(Id<IAsset> share, long shareAmount) {
		return 0;
	}

	@Override
	public QuoteRole role() {
		return QuoteRole.REVENUE;
	}
}
