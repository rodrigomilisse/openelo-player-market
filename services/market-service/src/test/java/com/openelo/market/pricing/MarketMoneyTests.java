package com.openelo.market.pricing;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.transaction.support.TransactionTemplate;

import com.openelo.market.common.IAsset;
import com.openelo.market.common.Id;

// ADR-0023 over the database: payout snapshots make mint prices proportional to the money in each
// player, and a resting sell below the mint price takes money out. Needs the local Postgres and Redis.
@SpringBootTest
class MarketMoneyTests {

	@Autowired
	MarketMoney money;

	@Autowired
	Quoter quoter;

	@Autowired
	ShareService shares;

	@Autowired
	TransactionTemplate tx;

	@Autowired
	org.springframework.jdbc.core.simple.JdbcClient jdbc;

	@Autowired
	Proportional proportional;

	private Instant next = Instant.now().plusSeconds(1);

	private Map<UUID, Long> snapshot(Map<UUID, Long> asks) {
		next = next.plusMillis(10);
		Instant at = next;
		tx.executeWithoutResult(s -> money.snapshot(at, asks));
		return asks;
	}

	// a mint recorded straight in the tables the snapshot reads, dated before the next snapshot
	private void minted(Id<IAsset> share, long base) {
		UUID id = UUID.randomUUID();
		UUID ledgerTx = jdbc.sql("SELECT id FROM ledger_transactions LIMIT 1").query(UUID.class).optional()
				.orElseThrow(() -> new IllegalStateException("run after a test that posted to the ledger"));
		jdbc.sql("INSERT INTO market_transactions (id, created_at, ledger_transaction_id) VALUES (:i, :t, :l)").param("i", id)
				.param("t", java.sql.Timestamp.from(next.plusMillis(1))).param("l", ledgerTx).update();
		jdbc.sql("INSERT INTO mints (id, share_id, base_credits) VALUES (:i, :s, :b)").param("i", id).param("s", share.value())
				.param("b", base).update();
	}

	private long price(Id<IAsset> share) {
		return tx.execute(s -> quoter.marginalPrice(share));
	}

	@Test
	void pricesFollowTheShareOfMoneyAndMoneyLeavesThroughLowSells() {
		Id<IAsset> a = tx.execute(s -> shares.listShare()), b = tx.execute(s -> shares.listShare()),
				nobody = tx.execute(s -> shares.listShare());
		snapshot(Map.of());
		minted(a, 300_000_000); // 300,000 credits
		minted(b, 100_000_000);
		next = next.plusMillis(5);
		snapshot(Map.of());

		long pa = price(a), pb = price(b);
		assertTrue(Math.abs(pa - 3 * pb) <= 3, "three times the money, three times the price: " + pa + " and " + pb);
		assertEquals(10, price(nobody), "a player nobody backs is on the floor");

		snapshot(Map.of(a.value(), pa / 10)); // holders offer A at a tenth of his mint price
		long after = price(a);
		assertTrue(after <= pa / 10 + 1, "money left A: " + after + " after " + pa);
		assertTrue(price(b) > pb, "and B's share of the market grew");
	}

	@Test
	void withLivePricesEveryMintMovesEveryPrice() {
		Id<IAsset> a = tx.execute(s -> shares.listShare()), b = tx.execute(s -> shares.listShare());
		minted(a, 100_000_000);
		minted(b, 100_000_000);
		next = next.plusMillis(5);
		snapshot(Map.of());
		MarketMoney live = new MarketMoney(jdbc, proportional, true), daily = new MarketMoney(jdbc, proportional, false);
		long before = proportional.marginalPrice(live.state(a));
		assertEquals(before, proportional.marginalPrice(daily.state(a)), "the same right after a payout");

		long others = live.state(a).others();
		minted(b, others); // as much money into B as the whole market held besides A
		long now = proportional.marginalPrice(live.state(a));
		assertTrue(now < before, "A's share falls at once: " + before + " to " + now);
		assertEquals(Proportional.priceOf(proportional.whole(), 100_000_000, 100_000_000 + 2 * others), now,
				"to his money over the whole market now");
		assertEquals(before, proportional.marginalPrice(daily.state(a)), "with live prices off, A waits for the payout");
	}
}
