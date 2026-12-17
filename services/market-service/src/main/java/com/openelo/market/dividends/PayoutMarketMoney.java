package com.openelo.market.dividends;

import java.util.OptionalLong;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import com.openelo.market.pricing.MarketMoney;

// The money the last dividend run recorded (ADR-0023). Pricing reads it once per quote.
@Component
class PayoutMarketMoney implements MarketMoney {

	private final JdbcClient jdbc;

	PayoutMarketMoney(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	@Override
	public OptionalLong creditsAtLastPayout() {
		return jdbc.sql("""
				SELECT credits_in_market FROM dividend_runs
				WHERE credits_in_market IS NOT NULL ORDER BY day DESC LIMIT 1""").query(Long.class).optional()
				.map(OptionalLong::of).orElse(OptionalLong.empty());
	}
}
