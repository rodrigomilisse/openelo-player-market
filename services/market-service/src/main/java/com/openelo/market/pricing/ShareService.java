package com.openelo.market.pricing;

import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import com.openelo.market.common.IAsset;
import com.openelo.market.common.Id;
import com.openelo.market.ledger.IAccount;
import com.openelo.market.ledger.Ledger;

import jakarta.transaction.Transactional;

@Service
public class ShareService {

	private static final Object SUPPLIES = new Object();

	private final Ledger ledger;

	private final JdbcClient jdbc;

	private final java.time.Clock clock;

	private final jakarta.persistence.EntityManager entityManager;

	public ShareService(Ledger ledger, JdbcClient jdbc, java.time.Clock clock,
			jakarta.persistence.EntityManager entityManager) {
		this.ledger = ledger;
		this.jdbc = jdbc;
		this.clock = clock;
		this.entityManager = entityManager;
	}

	// ADR-0021 A1.1: a player's share, listed once. Listing the same player again returns the
	// share he already has, so the daily listing job can be repeated safely.
	@Transactional
	public Id<IAsset> listShare(String playerId) {
		Optional<Id<IAsset>> existing = findShare(playerId);
		if (existing.isPresent()) {
			return existing.get();
		}
		Id<IAsset> share = listShare();
		entityManager.flush(); // the pool account must be in the table before shares references it
		int added = jdbc.sql("INSERT INTO shares (share_id, player_id, listed_at) VALUES (:s, :p, :t) ON CONFLICT DO NOTHING")
				.param("s", share.value()).param("p", playerId).param("t", java.sql.Timestamp.from(clock.instant()))
				.update();
		if (added == 0) { // listed concurrently: the other listing wins; this pool account stays unused
			return findShare(playerId).orElseThrow();
		}
		return share;
	}

	public Optional<Id<IAsset>> findShare(String playerId) {
		return jdbc.sql("SELECT share_id FROM shares WHERE player_id = :p").param("p", playerId).query(UUID.class)
				.optional().map(Id::new);
	}

	// the share takes the id of the account it opens, so finding a share's pool
	// needs no lookup
	@Transactional
	public Id<IAsset> listShare() {
		return new Id<>(ledger.openAccount().value());
	}

	public Id<IAccount> getPoolAccountId(Id<IAsset> share) {
		return new Id<>(share.value());
	}

	// TODO revisit whether remembering the supply per transaction is the best way to share it between
	// the quote components (see the pricing README)
	// Read once per transaction: the components of a quote all ask for it, and a
	// mint or redeem reads
	// the supply before it posts. A flow that posts and then reads again would see
	// the old value.
	public long getSupply(Id<IAsset> share) {
		return suppliesInThisTransaction().computeIfAbsent(share, this::readSupply);
	}

	// only mints move shares out of the pool
	public long getMintedSince(Id<IAsset> share, Instant since) {
		Id<IAccount> pool = getPoolAccountId(share);
		return ledger.getOutflow(pool, share, since);
	}

	// shares are issued from the pool, so the supply is minus its balance
	private long readSupply(Id<IAsset> share) {
		Id<IAccount> pool = getPoolAccountId(share);
		long poolBalance = ledger.getBalance(pool, share);
		return Math.negateExact(poolBalance);
	}

	@SuppressWarnings("unchecked")
	private Map<Id<IAsset>, Long> suppliesInThisTransaction() {
		if (!TransactionSynchronizationManager.hasResource(SUPPLIES)) {
			TransactionSynchronizationManager.bindResource(SUPPLIES, new HashMap<Id<IAsset>, Long>());
			TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
				@Override
				public void afterCompletion(int status) {
					TransactionSynchronizationManager.unbindResource(SUPPLIES);
				}
			});
		}
		return (Map<Id<IAsset>, Long>) TransactionSynchronizationManager.getResource(SUPPLIES);
	}
}
