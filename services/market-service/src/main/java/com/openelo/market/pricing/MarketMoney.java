package com.openelo.market.pricing;

import java.util.OptionalLong;

// The credits in the market when the last dividend payout ran (ADR-0023), in ledger units. Empty
// before the first payout. Implemented by the module that pays dividends; pricing only reads it.
public interface MarketMoney {

	OptionalLong creditsAtLastPayout();
}
