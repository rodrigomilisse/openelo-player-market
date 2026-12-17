package com.openelo.market.projection;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import com.openelo.market.common.IAsset;
import com.openelo.market.common.Id;
import com.openelo.market.pricing.MarketValue;
import com.openelo.market.pricing.Quote;
import com.openelo.market.pricing.Quoter;
import com.openelo.market.pricing.ShareService;

// Read side of the market over Postgres (ADR-0016 decision 9: what needs heat or the book reads
// Postgres, not Redis). Every amount is in the ledger's units: 1 credit = Quoter.CREDIT_UNIT.
@Service
public class MarketReads {

	static final UUID CREDITS = new UUID(0, 0);

	private final JdbcClient jdbc;

	private final Quoter quoter;

	private final ShareService shareService;

	private final TransactionTemplate transactions;

	private final MarketValue marketValue;

	MarketReads(JdbcClient jdbc, Quoter quoter, ShareService shareService, TransactionTemplate transactions,
			MarketValue marketValue) {
		this.marketValue = marketValue;
		this.jdbc = jdbc;
		this.quoter = quoter;
		this.shareService = shareService;
		this.transactions = transactions;
	}

	// What the first part of a player nobody holds costs right now: quoted on a share opened in a
	// transaction that is rolled back, so it is exactly what the curve would charge and leaves nothing
	// behind. It changes with the money in the market (ADR-0023), so it is not cached.
	public long firstMintPrice() {
		return transactions.execute(status -> {
			status.setRollbackOnly();
			Quote q = quoter.quoteMint(shareService.listShare(), 1);
			return Math.addExact(q.backing(), q.revenue());
		});
	}

	public record MintQuote(String side, long shares, long backing, long revenue, long total, long averagePrice) {
	}

	public record RedeemQuote(String side, long shares, long proceeds, long averagePrice) {
	}

	public record ShareRow(UUID shareId, String playerId, Instant listedAt, long supply, long mintPrice, Long redeemPrice,
			Long bestBid, Long bestAsk, Long lastPrice, Instant lastTradeAt, int holders, long value) {
	}

	public record Level(long price, long shares, int orders) {
	}

	public record Book(UUID shareId, List<Level> bids, List<Level> asks, long mintPrice, Long redeemPrice) {
	}

	public record PricePoint(Instant at, String kind, long price, long shares) {
	}

	public record OrderRow(UUID orderId, Instant createdAt, UUID shareId, String playerId, String side, long quantity,
			long limitPrice, long remaining, String status) {
	}

	public record ActivityRow(UUID transactionId, Instant at, String kind, UUID shareId, String playerId, long shares,
			long credits) {
	}

	public record Position(UUID shareId, String playerId, long shares, long cost, long averageCost) {
	}

	public boolean shareExists(UUID shareId) {
		return jdbc.sql("SELECT EXISTS (SELECT 1 FROM accounts WHERE id = :s)").param("s", shareId)
				.query(Boolean.class).single();
	}

	public Optional<UUID> shareOfPlayer(String playerId) {
		return shareService.findShare(playerId).map(Id::value);
	}

	@Transactional(readOnly = true)
	public long supply(UUID shareId) {
		return shareService.getSupply(new Id<>(shareId));
	}

	@Transactional(readOnly = true)
	public MintQuote quoteMint(UUID shareId, long shares) {
		Quote q = quoter.quoteMint(new Id<IAsset>(shareId), shares);
		long total = Math.addExact(q.backing(), q.revenue());
		return new MintQuote("BUY", shares, q.backing(), q.revenue(), total, shares == 0 ? 0 : total / shares);
	}

	@Transactional(readOnly = true)
	public RedeemQuote quoteRedeem(UUID shareId, long shares) {
		long proceeds = quoter.quoteRedeem(new Id<IAsset>(shareId), shares);
		return new RedeemQuote("SELL", shares, proceeds, shares == 0 ? 0 : proceeds / shares);
	}

	// The price of the next share minted and of the next one redeemed (none when nothing is out).
	private long nextMint(UUID share) {
		Quote q = quoter.quoteMint(new Id<IAsset>(share), 1);
		return Math.addExact(q.backing(), q.revenue());
	}

	// ADR-0023: a player's shown value comes from his cheapest resting sell, the next part on the curve or
	// a holder's ask below it.
	private long value(UUID share, Long bestAsk) {
		long mint = quoter.marginalPrice(new Id<IAsset>(share));
		return marketValue.value(bestAsk == null ? mint : Math.min(mint, bestAsk));
	}

	// There is no redemption (ADR-0021, owner's decision 2026-12-03): the curve never buys shares back.
	private Long nextRedeem(UUID share, long supply) {
		return null;
	}

	@Transactional(readOnly = true)
	public List<ShareRow> shares(List<String> playerIds) {
		Map<UUID, long[]> best = new HashMap<>(); // [bid, ask], 0 = none
		jdbc.sql("""
				SELECT o.share_id, max(o.limit_price) FILTER (WHERE o.side = 'BUY'),
				       min(o.limit_price) FILTER (WHERE o.side = 'SELL')
				FROM open_orders oo JOIN limit_orders o ON o.id = oo.order_id GROUP BY o.share_id""")
				.query(rs -> {
					best.put(rs.getObject(1, UUID.class), new long[] { rs.getLong(2), rs.getLong(3) });
				});
		Map<UUID, Object[]> last = new HashMap<>();
		jdbc.sql("""
				SELECT DISTINCT ON (o.share_id) o.share_id, o.limit_price, m.created_at
				FROM trades t JOIN market_transactions m ON m.id = t.id JOIN limit_orders o ON o.id = t.maker_order_id
				ORDER BY o.share_id, m.created_at DESC""").query(rs -> {
					last.put(rs.getObject(1, UUID.class),
							new Object[] { rs.getLong(2), rs.getTimestamp(3).toInstant() });
				});
		Map<UUID, Integer> holders = new HashMap<>();
		jdbc.sql("""
				SELECT b.asset_id, count(DISTINCT w.user_id)
				FROM account_balances b JOIN wallets w ON b.account_id IN (w.account_id, w.escrow_account_id)
				WHERE b.balance > 0 AND b.asset_id <> :credits GROUP BY b.asset_id""").param("credits", CREDITS)
				.query(rs -> {
					holders.put(rs.getObject(1, UUID.class), rs.getInt(2));
				});
		String filter = playerIds == null || playerIds.isEmpty() ? "" : " WHERE player_id IN (:players)";
		var sql = jdbc.sql("SELECT share_id, player_id, listed_at FROM shares" + filter + " ORDER BY listed_at, player_id");
		if (!filter.isEmpty()) {
			sql = sql.param("players", playerIds);
		}
		List<ShareRow> rows = new ArrayList<>();
		sql.query(rs -> {
			UUID share = rs.getObject(1, UUID.class);
			long supply = shareService.getSupply(new Id<>(share));
			long[] b = best.getOrDefault(share, new long[2]);
			Object[] l = last.get(share);
			rows.add(new ShareRow(share, rs.getString(2), rs.getTimestamp(3).toInstant(), supply, nextMint(share),
					nextRedeem(share, supply), b[0] == 0 ? null : b[0], b[1] == 0 ? null : b[1],
					l == null ? null : (Long) l[0], l == null ? null : (Instant) l[1], holders.getOrDefault(share, 0),
					value(share, b[1] == 0 ? null : b[1])));
		});
		return rows;
	}

	@Transactional(readOnly = true)
	public Book book(UUID shareId, int depth) {
		List<Level> bids = new ArrayList<>(), asks = new ArrayList<>();
		jdbc.sql("""
				SELECT o.side, o.limit_price, sum(oo.remaining), count(*)
				FROM open_orders oo JOIN limit_orders o ON o.id = oo.order_id
				WHERE o.share_id = :s GROUP BY o.side, o.limit_price""").param("s", shareId).query(rs -> {
					Level level = new Level(rs.getLong(2), rs.getLong(3), rs.getInt(4));
					("BUY".equals(rs.getString(1)) ? bids : asks).add(level);
				});
		bids.sort((a, b) -> Long.compare(b.price(), a.price()));
		asks.sort((a, b) -> Long.compare(a.price(), b.price()));
		long supply = shareService.getSupply(new Id<>(shareId));
		return new Book(shareId, bids.subList(0, Math.min(depth, bids.size())),
				asks.subList(0, Math.min(depth, asks.size())), nextMint(shareId), nextRedeem(shareId, supply));
	}

	// Trades (at the maker's price) and mints (credits paid ÷ shares: every credit posting of a mint
	// comes from the buyer, to the pool and the platform), newest first.
	public List<PricePoint> prices(UUID shareId, Instant since, int limit) {
		return jdbc.sql("""
				SELECT at, kind, price, shares FROM (
				  SELECT m.created_at AS at, 'trade' AS kind, o.limit_price AS price, sum(p.amount) AS shares
				  FROM trades t JOIN market_transactions m ON m.id = t.id
				  JOIN limit_orders o ON o.id = t.maker_order_id
				  JOIN postings p ON p.transaction_id = m.ledger_transaction_id AND p.asset_id = o.share_id
				  WHERE o.share_id = :s AND m.created_at >= :since
				  GROUP BY m.id, m.created_at, o.limit_price
				  UNION ALL
				  SELECT m.created_at, 'mint', sum(p.amount) FILTER (WHERE p.asset_id = :credits)
				         / nullif(sum(p.amount) FILTER (WHERE p.asset_id = :s), 0),
				         sum(p.amount) FILTER (WHERE p.asset_id = :s)
				  FROM mints mi JOIN market_transactions m ON m.id = mi.id
				  JOIN postings p ON p.transaction_id = m.ledger_transaction_id
				  WHERE m.created_at >= :since
				  GROUP BY m.id, m.created_at
				  HAVING sum(p.amount) FILTER (WHERE p.asset_id = :s) > 0
				) x ORDER BY at DESC LIMIT :n""").param("s", shareId).param("credits", CREDITS)
				.param("since", Timestamp.from(since)).param("n", limit)
				.query((rs, i) -> new PricePoint(rs.getTimestamp(1).toInstant(), rs.getString(2), rs.getLong(3),
						rs.getLong(4)))
				.list();
	}

	public List<OrderRow> orders(UUID userId, String status, int limit) {
		return jdbc.sql("""
				SELECT * FROM (
				  SELECT o.id, o.created_at, o.share_id, s.player_id, o.side, o.quantity, o.limit_price,
				         coalesce(oo.remaining, 0) AS remaining,
				         CASE WHEN c.order_id IS NOT NULL THEN 'cancelled' WHEN oo.order_id IS NOT NULL THEN 'open'
				              ELSE 'filled' END AS status
				  FROM limit_orders o
				  LEFT JOIN open_orders oo ON oo.order_id = o.id
				  LEFT JOIN order_cancellations c ON c.order_id = o.id
				  LEFT JOIN shares s ON s.share_id = o.share_id
				  WHERE o.user_id = :u) x
				WHERE (:status = 'all' OR status = :status)
				ORDER BY created_at DESC LIMIT :n""").param("u", userId).param("status", status).param("n", limit)
				.query((rs, i) -> new OrderRow(rs.getObject(1, UUID.class), rs.getTimestamp(2).toInstant(),
						rs.getObject(3, UUID.class), rs.getString(4), rs.getString(5), rs.getLong(6), rs.getLong(7),
						rs.getLong(8), rs.getString(9)))
				.list();
	}

	// Every market transaction that changed what the user holds (wallet and escrow together, so
	// moving credits or shares into escrow for an order is not a change), oldest first.
	public List<ActivityRow> activity(UUID userId) {
		record Move(UUID tx, Instant at, String kind, UUID asset, long delta) {
		}
		List<Move> moves = jdbc.sql("""
				WITH mine AS (
				  SELECT account_id AS a FROM wallets WHERE user_id = :u
				  UNION SELECT escrow_account_id FROM wallets WHERE user_id = :u),
				moves AS (
				  SELECT p.transaction_id, p.asset_id,
				         sum(CASE WHEN p.to_account_id IN (SELECT a FROM mine) THEN p.amount ELSE 0 END)
				       - sum(CASE WHEN p.from_account_id IN (SELECT a FROM mine) THEN p.amount ELSE 0 END) AS delta
				  FROM postings p
				  WHERE p.to_account_id IN (SELECT a FROM mine) OR p.from_account_id IN (SELECT a FROM mine)
				  GROUP BY p.transaction_id, p.asset_id)
				SELECT m.id, m.created_at,
				       CASE WHEN EXISTS (SELECT 1 FROM mints x WHERE x.id = m.id) THEN 'mint'
				            WHEN EXISTS (SELECT 1 FROM redeems x WHERE x.id = m.id) THEN 'redeem'
				            WHEN EXISTS (SELECT 1 FROM trades x WHERE x.id = m.id) THEN 'trade'
				            WHEN EXISTS (SELECT 1 FROM deposits x WHERE x.id = m.id) THEN 'deposit'
				            WHEN EXISTS (SELECT 1 FROM withdrawals x WHERE x.id = m.id) THEN 'withdrawal'
			            WHEN EXISTS (SELECT 1 FROM dividend_payments x WHERE x.id = m.id) THEN 'dividend'
				            ELSE 'other' END,
				       mv.asset_id, mv.delta
				FROM moves mv JOIN market_transactions m ON m.ledger_transaction_id = mv.transaction_id
				WHERE mv.delta <> 0
				ORDER BY m.created_at, m.id""").param("u", userId)
				.query((rs, i) -> new Move(rs.getObject(1, UUID.class), rs.getTimestamp(2).toInstant(), rs.getString(3),
						rs.getObject(4, UUID.class), rs.getLong(5)))
				.list();
		Map<UUID, String> players = playersByShare();
		Map<UUID, ActivityRow> rows = new LinkedHashMap<>();
		for (Move m : moves) {
			ActivityRow row = rows.getOrDefault(m.tx, new ActivityRow(m.tx, m.at, m.kind, null, null, 0, 0));
			if (CREDITS.equals(m.asset)) {
				row = new ActivityRow(row.transactionId(), row.at(), row.kind(), row.shareId(), row.playerId(),
						row.shares(), row.credits() + m.delta);
			} else {
				row = new ActivityRow(row.transactionId(), row.at(), row.kind(), m.asset, players.get(m.asset),
						row.shares() + m.delta, row.credits());
			}
			rows.put(m.tx, row);
		}
		return new ArrayList<>(rows.values());
	}

	// Average cost: a buy adds what it cost; a sale removes the same fraction of the cost as of
	// the shares (FEATURES.md: what the site already shows).
	public List<Position> positions(UUID userId) {
		Map<UUID, long[]> held = new LinkedHashMap<>(); // [shares, cost]
		for (ActivityRow row : activity(userId)) {
			if (row.shareId() == null || row.shares() == 0) {
				continue;
			}
			long[] h = held.computeIfAbsent(row.shareId(), k -> new long[2]);
			if (row.shares() > 0) {
				h[1] += Math.max(0, -row.credits());
				h[0] += row.shares();
			} else {
				long sold = -row.shares();
				h[1] = h[0] == 0 ? 0 : h[1] - Math.multiplyExact(h[1], sold) / h[0];
				h[0] -= sold;
			}
		}
		Map<UUID, String> players = playersByShare();
		List<Position> positions = new ArrayList<>();
		held.forEach((share, h) -> {
			if (h[0] > 0) {
				positions.add(new Position(share, players.get(share), h[0], h[1], h[1] / h[0]));
			}
		});
		return positions;
	}

	private Map<UUID, String> playersByShare() {
		Map<UUID, String> players = new HashMap<>();
		jdbc.sql("SELECT share_id, player_id FROM shares").query(rs -> {
			players.put(rs.getObject(1, UUID.class), rs.getString(2));
		});
		return players;
	}

	public List<String> watchlist(UUID userId) {
		return jdbc.sql("SELECT player_id FROM watchlist WHERE user_id = :u ORDER BY added_at").param("u", userId)
				.query(String.class).list();
	}

	public void watch(UUID userId, String playerId, Instant now) {
		jdbc.sql("INSERT INTO watchlist (user_id, player_id, added_at) VALUES (:u, :p, :t) ON CONFLICT DO NOTHING")
				.param("u", userId).param("p", playerId).param("t", Timestamp.from(now)).update();
	}

	public void unwatch(UUID userId, String playerId) {
		jdbc.sql("DELETE FROM watchlist WHERE user_id = :u AND player_id = :p").param("u", userId).param("p", playerId)
				.update();
	}

	public boolean userExists(UUID userId) {
		return jdbc.sql("SELECT EXISTS (SELECT 1 FROM users WHERE id = :u)").param("u", userId).query(Boolean.class)
				.single();
	}
}
