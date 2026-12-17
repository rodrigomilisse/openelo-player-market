package com.openelo.market.trading;

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;

import com.openelo.market.pricing.MarketScale;
import com.openelo.market.trading.banking.BankService;

// ADR-0023: the curve reads the money in the market live, so a new user's grant flattens it at once.
// Needs the local Postgres and Redis (infra/compose.yml).
@SpringBootTest
class MarketMoneyTests {

	@Autowired
	MarketScale scale;

	@Autowired
	SignUp signUp;

	@Autowired
	BankService bank;

	@Test
	void aGrantChangesTheScaleAtOnce() {
		long before = scale.factor().current();
		bank.deposit(signUp.signUp("joiner"), 10_000_000);
		assertEquals(before + 10_000_000, scale.factor().current());
		assertEquals(10_000_000L, scale.factor().reference(), "one user's 10,000-credit grant by default");
	}
}
