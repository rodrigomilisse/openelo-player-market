package com.openelo.market.trading;

import java.util.UUID;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import com.openelo.market.common.IAsset;
import com.openelo.market.common.Id;
import com.openelo.market.ledger.IAccount;
import com.openelo.market.ledger.Ledger;

// The platform's own ledger accounts. They are kept in platform_accounts so they are the same
// accounts after a restart: the dividend pool is only a pool if its balance survives.
@Component
public class Platform {

	private static final Id<IAsset> CREDITS = new Id<>(new UUID(0, 0));

	private final Id<IAccount> accountId;

	private final Id<IAccount> poolAccountId;

	Platform(Ledger ledger, TransactionTemplate transactionTemplate, JdbcClient jdbc) {
		// no proxy exists yet during construction, so @Transactional can't be used here
		this.accountId = named("treasury", ledger, transactionTemplate, jdbc);
		this.poolAccountId = named("dividend-pool", ledger, transactionTemplate, jdbc);
	}

	private static Id<IAccount> named(String name, Ledger ledger, TransactionTemplate tx, JdbcClient jdbc) {
		UUID existing = jdbc.sql("SELECT account_id FROM platform_accounts WHERE name = :n").param("n", name)
				.query(UUID.class).optional().orElse(null);
		if (existing != null) {
			return new Id<>(existing);
		}
		Id<IAccount> created = tx.execute(status -> ledger.openAccount());
		jdbc.sql("INSERT INTO platform_accounts (name, account_id) VALUES (:n, :a)").param("n", name)
				.param("a", created.value()).update();
		return created;
	}

	public Id<IAsset> getCreditsId() {
		return CREDITS;
	}

	/** Where play credits come from and return to (deposits, withdrawals). */
	public Id<IAccount> getAccountId() {
		return accountId;
	}

	/** Collects every credit paid to mint and every trade fee; its balance is what dividends pay out of. */
	public Id<IAccount> getPoolAccountId() {
		return poolAccountId;
	}
}
