package com.openelo.market.dividends;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.time.LocalDate;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.simple.JdbcClient;

import com.openelo.market.pricing.MarketScale;
import com.openelo.market.trading.SignUp;
import com.openelo.market.trading.banking.BankService;

// ADR-0023: the money the curve is scaled by. Needs the local Postgres and Redis (infra/compose.yml).
@SpringBootTest
class MarketMoneySnapshotTests {

	private static final LocalDate FAR_DAY = LocalDate.of(2999, 1, 1);

	@Autowired
	DividendService dividends;

	@Autowired
	PayoutMarketMoney money;

	@Autowired
	MarketScale scale;

	@Autowired
	SignUp signUp;

	@Autowired
	BankService bank;

	@Autowired
	JdbcClient jdbc;

	@AfterEach
	void removeRun() {
		jdbc.sql("DELETE FROM dividend_runs WHERE day = :d").param("d", FAR_DAY).update();
	}

	@Test
	void theMoneyInTheMarketIsWhatTheTreasuryIssued() {
		long before = dividends.creditsInMarket();
		bank.deposit(signUp.signUp("snapshot"), 7_000);
		assertEquals(before + 7_000, dividends.creditsInMarket());
	}

	@Test
	void theCurveIsScaledByTheLastRecordedRun() {
		jdbc.sql("""
				INSERT INTO dividend_runs (day, pool, payout, paid, total_weight, holders, created_at, credits_in_market)
				VALUES (:d, 0, 0, 0, 0, 0, now(), 123456789)""").param("d", FAR_DAY).update();
		assertEquals(123_456_789L, money.creditsAtLastPayout().getAsLong());
		assertEquals(123_456_789L, scale.factor().current());
		assertEquals(1_000_000_000L, scale.factor().reference(), "1,000,000 credits by default");
	}
}
