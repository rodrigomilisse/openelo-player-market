package com.openelo.market.pricing;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import com.openelo.market.common.IAsset;
import com.openelo.market.common.Id;

// ADR-0023: the money in each player, as the mint price reads it.
//
// At every dividend payout a snapshot records each player's money and the total. Between payouts a
// player's state is his snapshot money, everyone else's snapshot money, and the base credits minted into
// him since: only his own minting moves his price, so mints of different players never wait on each other.
// Before the first snapshot there is no reference yet, so everyone else's money is read live.
//
// With openelo.market.live-prices on, everyone else's money is read live all the time: their snapshot
// money plus what was minted into them since, so every mint moves every price at once. For testing; it
// makes mints of different players read each other's writes. Money still leaves only at a payout.
//
// A player's money is the base credits minted into him, cut back at each snapshot to what his cheapest
// resting sell implies: when holders offer him below his mint price, money leaves him.
@Service
public class MarketMoney {

	private static final Object STATES = new Object();

	public record Snapshot(Instant takenAt, long total) {
	}

	private final JdbcClient jdbc;

	private final Proportional proportional;

	private final boolean live;

	MarketMoney(JdbcClient jdbc, Proportional proportional, @Value("${openelo.market.live-prices:false}") boolean live) {
		this.jdbc = jdbc;
		this.proportional = proportional;
		this.live = live;
	}

	public Optional<Snapshot> lastSnapshot() {
		return jdbc.sql("SELECT taken_at, total_money FROM market_snapshots ORDER BY taken_at DESC LIMIT 1")
				.query((rs, i) -> new Snapshot(rs.getTimestamp(1).toInstant(), rs.getLong(2))).optional();
	}

	// Read once per transaction and share, like the supply: every component of one quote sees the same state.
	public Proportional.State state(Id<IAsset> share) {
		if (!TransactionSynchronizationManager.isSynchronizationActive()) {
			return readState(share.value());
		}
		@SuppressWarnings("unchecked")
		Map<UUID, Proportional.State> states = (Map<UUID, Proportional.State>) TransactionSynchronizationManager.getResource(STATES);
		if (states == null) {
			Map<UUID, Proportional.State> fresh = new HashMap<>();
			TransactionSynchronizationManager.bindResource(STATES, fresh);
			TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
				@Override
				public void afterCompletion(int status) {
					TransactionSynchronizationManager.unbindResource(STATES);
				}
			});
			states = fresh;
		}
		return states.computeIfAbsent(share.value(), this::readState);
	}

	/** Base credits minted into the player since the given time. */
	public long mintedSince(UUID share, Instant since) {
		return jdbc.sql("""
				SELECT coalesce(sum(mi.base_credits), 0) FROM mints mi JOIN market_transactions m ON m.id = mi.id
				WHERE mi.share_id = :s AND m.created_at > :t""").param("s", share).param("t", Timestamp.from(since))
				.query(Long.class).single();
	}

	private long mintedIntoAllSince(Instant since) {
		return jdbc.sql("""
				SELECT coalesce(sum(mi.base_credits), 0) FROM mints mi JOIN market_transactions m ON m.id = mi.id
				WHERE mi.share_id IS NOT NULL AND m.created_at > :t""").param("t", Timestamp.from(since))
				.query(Long.class).single();
	}

	private Proportional.State readState(UUID share) {
		Optional<Snapshot> last = lastSnapshot();
		Instant since = last.map(Snapshot::takenAt).orElse(Instant.EPOCH);
		long today = mintedSince(share, since);
		if (last.isPresent() && last.get().total() > 0) {
			long own = jdbc.sql("SELECT money FROM player_money WHERE taken_at = :t AND share_id = :s")
					.param("t", Timestamp.from(since)).param("s", share).query(Long.class).optional().orElse(0L);
			long others = last.get().total() - own;
			if (live) {
				others = Math.addExact(others, mintedIntoAllSince(since) - today);
			}
			return new Proportional.State(own, others, today);
		}
		return new Proportional.State(0, mintedIntoAllSince(since) - today, today);
	}

	/**
	 * Records the money in every player at a payout. Each player's money is his previous snapshot money
	 * plus what was minted into him since; then, where his cheapest resting sell is below the price that
	 * money gives him, his money is cut to the amount that prices him at that sell against everyone else's
	 * money. When several players are cut at once, each cut is taken against the others before theirs, so
	 * their prices land a little above their asks. Runs inside the payout's transaction.
	 */
	public Snapshot snapshot(Instant at, Map<UUID, Long> bestAsks) {
		Optional<Snapshot> last = lastSnapshot();
		Instant since = last.map(Snapshot::takenAt).orElse(Instant.EPOCH);
		Map<UUID, Long> money = new LinkedHashMap<>();
		if (last.isPresent()) {
			jdbc.sql("SELECT share_id, money FROM player_money WHERE taken_at = :t").param("t", Timestamp.from(since))
					.query(rs -> {
						money.put(rs.getObject(1, UUID.class), rs.getLong(2));
					});
		}
		jdbc.sql("""
				SELECT mi.share_id, sum(mi.base_credits) FROM mints mi JOIN market_transactions m ON m.id = mi.id
				WHERE mi.share_id IS NOT NULL AND m.created_at > :t AND m.created_at <= :at GROUP BY mi.share_id""")
				.param("t", Timestamp.from(since)).param("at", Timestamp.from(at)).query(rs -> {
					money.merge(rs.getObject(1, UUID.class), rs.getLong(2), Math::addExact);
				});
		long total = money.values().stream().mapToLong(Long::longValue).sum();
		Map<UUID, Long> kept = new LinkedHashMap<>();
		money.forEach((share, m) -> {
			Long ask = bestAsks.get(share);
			long others = total - m;
			// a player alone in the market is the whole market whatever is asked for him
			if (ask != null && others > 0 && ask < Proportional.priceOf(proportional.whole(), m, total)) {
				// the money that puts his price at the ask against everyone else's: whole × m ÷ (others + m) = ask
				long cut = BigDecimal.valueOf(ask).multiply(BigDecimal.valueOf(others))
						.divide(BigDecimal.valueOf(proportional.whole() - ask), 0, RoundingMode.FLOOR).longValueExact();
				m = Math.min(cut, m);
			}
			if (m > 0) {
				kept.put(share, m);
			}
		});
		long newTotal = kept.values().stream().mapToLong(Long::longValue).sum();
		jdbc.sql("INSERT INTO market_snapshots (taken_at, total_money) VALUES (:at, :total)").param("at", Timestamp.from(at))
				.param("total", newTotal).update();
		kept.forEach((share, m) -> jdbc.sql("INSERT INTO player_money (taken_at, share_id, money) VALUES (:at, :s, :m)")
				.param("at", Timestamp.from(at)).param("s", share).param("m", m).update());
		return new Snapshot(at, newTotal);
	}
}
