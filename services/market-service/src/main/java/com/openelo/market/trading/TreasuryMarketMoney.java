package com.openelo.market.trading;

import org.springframework.stereotype.Component;

import com.openelo.market.ledger.Ledger;
import com.openelo.market.pricing.MarketMoney;

// Every credit the treasury has issued and not taken back: wallets, escrow and the dividend pool
// (ADR-0023). Trading moves credits between them and never changes it; only grants and withdrawals do,
// so it changes exactly when someone joins.
@Component
class TreasuryMarketMoney implements MarketMoney {

	private final Ledger ledger;

	private final Platform platform;

	TreasuryMarketMoney(Ledger ledger, Platform platform) {
		this.ledger = ledger;
		this.platform = platform;
	}

	@Override
	public long creditsInMarket() {
		return Math.negateExact(ledger.getBalance(platform.getAccountId(), platform.getCreditsId()));
	}
}
