package com.openelo.market.pricing;

import java.util.List;
import java.util.function.ToLongFunction;

import org.springframework.stereotype.Service;

import com.openelo.market.common.IAsset;
import com.openelo.market.common.Id;

@Service
public final class Quoter {

	// credits are stored in units this fine: 1 credit = CREDIT_UNIT units in every amount
	public static final long CREDIT_UNIT = Curve.PRICE_UNIT;

	// A player's shown value is his marginal price × VALUE_PARTS, the same number for every player, so
	// values compare as prices do (ADR-0023). A display convention: supply is not capped at it.
	public static final long VALUE_PARTS = 1_000_000;

	private final ShareService shareService;

	private final List<QuoteComponent> components;

	private final TradeFee tradeFee;

	private final Curve curve;

	Quoter(ShareService shareService, List<QuoteComponent> components, TradeFee tradeFee, Curve curve) {
		this.shareService = shareService;
		this.components = components;
		this.tradeFee = tradeFee;
		this.curve = curve;
	}

	// the base curve price of the next share, before heat and fee
	public long marginalPrice(Id<IAsset> share) {
		return curve.marginalPrice(share);
	}

	// the player's shown value in ledger units: marginal price × VALUE_PARTS
	public long value(Id<IAsset> share) {
		return Math.multiplyExact(marginalPrice(share), VALUE_PARTS);
	}

	public Quote quoteMint(Id<IAsset> share, long shareAmount) {
		requireNatural(shareAmount);
		long backing = total(QuoteRole.BACKING, component -> component.walkUp(share, shareAmount));
		long revenue = total(QuoteRole.REVENUE, component -> component.walkUp(share, shareAmount));
		return new Quote(backing, revenue);
	}

	public long quoteRedeem(Id<IAsset> share, long shareAmount) {
		requireNatural(shareAmount);
		requireAvailable(share, shareAmount);
		return total(QuoteRole.BACKING, component -> component.walkDown(share, shareAmount));
	}

	public long quoteTradeFee(long price, long shareAmount) {
		return tradeFee.of(Math.multiplyExact(price, shareAmount));
	}

	public long getTick() {
		return TradeFee.TICK;
	}

	private long total(QuoteRole role, ToLongFunction<QuoteComponent> price) {
		return components.stream().filter(component -> component.role() == role).mapToLong(price)
				.reduce(0L, Math::addExact);
	}

	private void requireAvailable(Id<IAsset> share, long shareAmount) {
		long supply = shareService.getSupply(share);
		if (shareAmount > supply) {
			throw new IllegalArgumentException("Cannot redeem " + shareAmount + " shares, only " + supply + " exist");
		}
	}

	private void requireNatural(long shareAmount) {
		if (shareAmount < 0) {
			throw new IllegalArgumentException("Share amount cannot be negative, was " + shareAmount);
		}
	}
}
