package com.openelo.market.pricing;

// The credits in the market right now (ADR-0023), in ledger units: every credit the treasury has
// issued and not taken back. Implemented by the module that owns the treasury; pricing only reads it.
public interface MarketMoney {

	long creditsInMarket();
}
