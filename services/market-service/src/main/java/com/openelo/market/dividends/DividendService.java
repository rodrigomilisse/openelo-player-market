package com.openelo.market.dividends;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import com.openelo.market.common.Id;
import com.openelo.market.ledger.IAccount;
import com.openelo.market.ledger.Ledger;
import com.openelo.market.ledger.Posting;
import com.openelo.market.pricing.MarketMoney;
import com.openelo.market.trading.MarketTransactionRepository;
import com.openelo.market.trading.Platform;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

// Dividends (ADR-0019 and ADR-0020, simplified for the beta): once a UTC day, a fixed fraction of the
// pool (every mint and trade fee collected) is split across every share held, weighted by
// 2^(rating / S) of its player at that day's rating. Players with no match in the last year are
// inactive and carry no weight. Holders are paid straight away, one ledger transaction a day, so
// there is no index to settle later; ADR-0020's index is the way to go when holders number thousands.
@Service
public class DividendService {

	private static final Logger LOG = LoggerFactory.getLogger(DividendService.class);

	private static final JsonMapper JSON = JsonMapper.builder().build();

	/** One holding: a user's shares of one player, wallet and escrow together. */
	public record Holding(UUID userId, UUID accountId, UUID shareId, String playerId, long shares) {
	}

	public record Rated(long rating, boolean active) {
	}

	public record Plan(long pool, long payout, double totalWeight, Map<Holding, Long> amounts, Map<Holding, Double> weights) {
	}

	private final JdbcClient jdbc;

	private final Ledger ledger;

	private final MarketMoney marketMoney;

	private final Platform platform;

	private final MarketTransactionRepository transactions;

	private final TransactionTemplate tx;

	private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();

	private final String ratingsUrl;

	private final double dailyRate;

	private final double scale;

	DividendService(JdbcClient jdbc, Ledger ledger, Platform platform, MarketTransactionRepository transactions,
			TransactionTemplate tx, @Value("${openelo.ratings.url:http://rating-api:8082}") String ratingsUrl,
			@Value("${openelo.dividends.daily-rate:0.0035}") double dailyRate,
			@Value("${openelo.dividends.rating-scale:128}") double scale, MarketMoney marketMoney) {
		this.marketMoney = marketMoney;
		this.jdbc = jdbc;
		this.ledger = ledger;
		this.platform = platform;
		this.transactions = transactions;
		this.tx = tx;
		this.ratingsUrl = ratingsUrl;
		this.dailyRate = dailyRate;
		this.scale = scale;
	}

	public static LocalDate today() {
		return LocalDate.now(ZoneOffset.UTC);
	}

	public static Instant nextPayoutAt() {
		return today().plusDays(1).atStartOfDay().toInstant(ZoneOffset.UTC);
	}

	public long poolBalance() {
		return tx.execute(s -> ledger.getBalance(platform.getPoolAccountId(), platform.getCreditsId()));
	}

	/** Checked every hour: the first check after 00:00 UTC pays the day, a restart catches up. */
	@Scheduled(initialDelayString = "PT1M", fixedDelayString = "PT1H")
	void payToday() {
		try {
			runFor(today());
		} catch (RuntimeException e) {
			LOG.warn("Dividend run for {} failed, will retry: {}", today(), e.toString());
		}
	}

	/** Pays one day once. Returns false when the day was already paid. */
	public boolean runFor(LocalDate day) {
		if (jdbc.sql("SELECT count(*) FROM dividend_runs WHERE day = :d").param("d", day).query(Long.class).single() > 0) {
			return false;
		}
		Plan plan = plan();
		Instant now = Instant.now();
		tx.executeWithoutResult(status -> {
			long paid = plan.amounts().values().stream().mapToLong(Long::longValue).sum();
			jdbc.sql("""
					INSERT INTO dividend_runs (day, pool, payout, paid, total_weight, holders, created_at)
					VALUES (:d, :pool, :payout, :paid, :w, :h, :now)""").param("d", day).param("pool", plan.pool())
					.param("payout", plan.payout()).param("paid", paid).param("w", plan.totalWeight())
					.param("h", (int) plan.amounts().keySet().stream().map(Holding::userId).distinct().count())
					.param("now", java.sql.Timestamp.from(now)).update();
			// ADR-0023: the money in each player as of this payout; the next day's mint prices read it
			marketMoney.snapshot(now, bestAsks());
			if (paid == 0) {
				return;
			}
			Map<UUID, Long> perAccount = new LinkedHashMap<>();
			plan.amounts().forEach((h, a) -> perAccount.merge(h.accountId(), a, Long::sum));
			List<Posting> postings = new ArrayList<>();
			perAccount.forEach((account, amount) -> postings
					.add(new Posting(platform.getPoolAccountId(), new Id<IAccount>(account), amount, platform.getCreditsId())));
			DividendPayment payment = new DividendPayment(postings);
			payment.setLedgerTransactionId(ledger.post(payment));
			transactions.save(payment);
			plan.amounts().forEach((h, a) -> jdbc.sql("""
					INSERT INTO dividend_payouts (day, user_id, share_id, player_id, shares, amount)
					VALUES (:d, :u, :s, :p, :n, :a)""").param("d", day).param("u", h.userId()).param("s", h.shareId())
					.param("p", h.playerId()).param("n", h.shares()).param("a", a).update());
		});
		LOG.info("Dividends for {}: pool {} payout {} to {} holdings", day, plan.pool(), plan.payout(), plan.amounts().size());
		return true;
	}

	private volatile Plan cached;

	private volatile long cachedAt;

	/** The same plan for pages that ask all the time: at most one rating lookup round a minute. */
	public synchronized Plan cachedPlan() {
		if (cached == null || System.currentTimeMillis() - cachedAt > 60_000) {
			cached = plan();
			cachedAt = System.currentTimeMillis();
		}
		return cached;
	}

	public double dailyRate() {
		return dailyRate;
	}

	public double ratingScale() {
		return scale;
	}

	/** What the next payout would be if ratings and holdings stayed as they are right now. */
	public Plan plan() {
		long pool = poolBalance();
		long payout = (long) Math.floor(Math.max(0, pool) * dailyRate);
		List<Holding> holdings = holdings();
		Map<String, Rated> ratings = new HashMap<>();
		for (Holding h : holdings) {
			ratings.computeIfAbsent(h.playerId(), this::rating);
		}
		return split(pool, payout, holdings, ratings);
	}

	/** The split itself: pure, so it is tested without a database. */
	Plan split(long pool, long payout, List<Holding> holdings, Map<String, Rated> ratings) {
		double total = 0;
		Map<Holding, Double> weights = new LinkedHashMap<>();
		for (Holding h : holdings) {
			Rated r = ratings.get(h.playerId());
			if (r == null || !r.active()) {
				continue;
			}
			double w = h.shares() * weight(r.rating());
			weights.put(h, w);
			total += w;
		}
		Map<Holding, Long> amounts = new LinkedHashMap<>();
		if (total > 0 && payout > 0) {
			for (var e : weights.entrySet()) {
				long amount = (long) Math.floor(payout * (e.getValue() / total));
				if (amount > 0) {
					amounts.put(e.getKey(), amount);
				}
			}
		}
		return new Plan(pool, payout, total, amounts, weights);
	}

	double weight(long rating) {
		return Math.pow(2, rating / scale);
	}

	// each player's cheapest resting sell on the book
	private Map<UUID, Long> bestAsks() {
		Map<UUID, Long> asks = new HashMap<>();
		jdbc.sql("""
				SELECT o.share_id, min(o.limit_price) FROM open_orders oo JOIN limit_orders o ON o.id = oo.order_id
				WHERE o.side = 'SELL' GROUP BY o.share_id""").query(rs -> {
					asks.put(rs.getObject(1, UUID.class), rs.getLong(2));
				});
		return asks;
	}

	private List<Holding> holdings() {
		return jdbc.sql("""
				SELECT w.user_id, w.account_id, s.share_id, s.player_id, sum(b.balance)
				FROM wallets w
				JOIN account_balances b ON b.account_id IN (w.account_id, w.escrow_account_id)
				JOIN shares s ON s.share_id = b.asset_id
				WHERE b.balance > 0
				GROUP BY w.user_id, w.account_id, s.share_id, s.player_id""")
				.query((rs, i) -> new Holding(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getObject(3, UUID.class),
						rs.getString(4), rs.getLong(5)))
				.list();
	}

	// An unreachable rating service stops the run (it retries within the hour) rather than paying by a stale rating.
	private Rated rating(String playerId) {
		try {
			HttpResponse<String> response = http.send(
					HttpRequest.newBuilder(URI.create(ratingsUrl + "/players/" + playerId)).timeout(Duration.ofSeconds(10)).build(),
					HttpResponse.BodyHandlers.ofString());
			if (response.statusCode() == 404) {
				return new Rated(0, false);
			}
			if (response.statusCode() != 200) {
				throw new IllegalStateException("rating service answered " + response.statusCode());
			}
			JsonNode body = JSON.readTree(response.body());
			return new Rated(body.get("rating").asLong(), body.get("active") == null || body.get("active").asBoolean());
		} catch (java.io.IOException e) {
			throw new IllegalStateException("rating service unreachable", e);
		} catch (InterruptedException e) {
			Thread.currentThread().interrupt();
			throw new IllegalStateException(e);
		}
	}
}
