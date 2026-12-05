package com.openelo.market.dividends;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import com.openelo.market.pricing.Quoter;

// Amounts are in credits (the ledger's units divided by the credit unit), like the rest of the site.
@RestController
class DividendController {

	private final DividendService dividends;

	private final JdbcClient jdbc;

	DividendController(DividendService dividends, JdbcClient jdbc) {
		this.dividends = dividends;
		this.jdbc = jdbc;
	}

	private static double credits(long units) {
		return (double) units / Quoter.CREDIT_UNIT;
	}

	@GetMapping("dividends/pool")
	Map<String, Object> pool() {
		Map<String, Object> out = new LinkedHashMap<>();
		out.put("balance", credits(dividends.poolBalance()));
		out.put("dailyRate", dividends.dailyRate());
		out.put("ratingScale", dividends.ratingScale());
		try {
			var plan = dividends.cachedPlan();
			out.put("payout", credits(plan.payout()));
			out.put("totalWeight", plan.totalWeight());
		} catch (RuntimeException e) {
			out.put("payout", null); // ratings unreachable: the pool numbers still stand
			out.put("totalWeight", null);
		}
		out.put("nextPayoutAt", DividendService.nextPayoutAt());
		var last = jdbc.sql("SELECT day, payout, paid, holders, total_weight FROM dividend_runs ORDER BY day DESC LIMIT 1")
				.query((rs, i) -> {
					Map<String, Object> m = new LinkedHashMap<>();
					m.put("day", rs.getDate(1).toLocalDate().toString());
					m.put("payout", credits(rs.getLong(2)));
					m.put("paid", credits(rs.getLong(3)));
					m.put("holders", rs.getInt(4));
					m.put("totalWeight", rs.getDouble(5));
					return m;
				}).optional();
		out.put("lastPayout", last.orElse(null));
		return out;
	}

	@GetMapping("dividends/history")
	List<Map<String, Object>> history(@RequestParam(defaultValue = "30") int days) {
		return jdbc.sql("SELECT day, payout, paid, holders FROM dividend_runs ORDER BY day DESC LIMIT :n")
				.param("n", Math.max(1, Math.min(days, 365))).query((rs, i) -> {
					Map<String, Object> m = new LinkedHashMap<>();
					m.put("day", rs.getDate(1).toLocalDate().toString());
					m.put("payout", credits(rs.getLong(2)));
					m.put("paid", credits(rs.getLong(3)));
					m.put("holders", rs.getInt(4));
					return m;
				}).list();
	}

	/** What one user has been paid, and what the next payout would be at today's holdings and ratings. */
	@GetMapping("users/{userId}/dividends")
	Map<String, Object> mine(@PathVariable UUID userId) {
		if (jdbc.sql("SELECT count(*) FROM users WHERE id = :u").param("u", userId).query(Long.class).single() == 0) {
			throw new ResponseStatusException(HttpStatus.NOT_FOUND, "No such user");
		}
		List<Map<String, Object>> payouts = jdbc.sql("""
				SELECT day, player_id, shares, amount FROM dividend_payouts WHERE user_id = :u
				ORDER BY day DESC, amount DESC LIMIT 200""").param("u", userId).query((rs, i) -> {
			Map<String, Object> m = new LinkedHashMap<>();
			m.put("day", rs.getDate(1).toLocalDate().toString());
			m.put("playerId", rs.getString(2));
			m.put("shares", rs.getLong(3));
			m.put("amount", credits(rs.getLong(4)));
			return m;
		}).list();
		long total = jdbc.sql("SELECT coalesce(sum(amount), 0) FROM dividend_payouts WHERE user_id = :u").param("u", userId)
				.query(Long.class).single();
		Map<String, Double> next = new LinkedHashMap<>();
		double nextTotal = 0;
		double myWeight = 0;
		boolean projected = true;
		try {
			var plan = dividends.cachedPlan();
			for (var e : plan.amounts().entrySet()) {
				if (e.getKey().userId().equals(userId)) {
					next.merge(e.getKey().playerId(), credits(e.getValue()), Double::sum);
					nextTotal += credits(e.getValue());
				}
			}
			for (var e : plan.weights().entrySet()) {
				if (e.getKey().userId().equals(userId)) {
					myWeight += e.getValue();
				}
			}
		} catch (RuntimeException e) {
			projected = false; // ratings unreachable: what was paid is still true, the projection waits
		}
		Map<String, Object> out = new LinkedHashMap<>();
		out.put("totalPaid", credits(total));
		out.put("next", projected ? nextTotal : null);
		out.put("nextByPlayer", next);
		out.put("weight", projected ? myWeight : null);
		out.put("nextPayoutAt", DividendService.nextPayoutAt());
		out.put("payouts", payouts);
		return out;
	}
}
