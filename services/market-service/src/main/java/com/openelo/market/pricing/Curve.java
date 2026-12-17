package com.openelo.market.pricing;

import org.springframework.stereotype.Component;

import com.openelo.market.common.IAsset;
import com.openelo.market.common.Id;

// ADR-0023: the base price of a mint, directly proportional to the player's share of the money in the
// market (see Proportional and MarketMoney). The fewest base credits that buy the parts, so a buyer
// never pays for a fraction of a part he does not get.
@Component
final class Curve implements QuoteComponent {

	// credits are stored in units this fine
	static final long PRICE_UNIT = 1000;

	private final MarketMoney money;

	private final Proportional proportional;

	Curve(MarketMoney money, Proportional proportional) {
		this.money = money;
		this.proportional = proportional;
	}

	@Override
	public QuoteRole role() {
		return QuoteRole.BACKING;
	}

	@Override
	public long walkUp(Id<IAsset> share, long shareAmount) {
		return proportional.cost(money.state(share), shareAmount);
	}

	// there is no redemption (ADR-0021): the curve never pays for parts
	@Override
	public long walkDown(Id<IAsset> share, long shareAmount) {
		return 0;
	}

	long marginalPrice(Id<IAsset> share) {
		return proportional.marginalPrice(money.state(share));
	}
}
