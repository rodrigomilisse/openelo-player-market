package com.openelo.market.admin;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

// Read-only owner view: every user with email, credits and shares held. Switched off unless
// OPENELO_ADMIN_TOKEN is set; every call must send it in the X-Admin-Token header.
@RestController
@RequestMapping("admin")
class AdminController {

	private static final UUID CREDITS = new UUID(0, 0);

	private final JdbcClient jdbc;

	private final byte[] token;

	AdminController(JdbcClient jdbc, @Value("${openelo.admin-token:}") String token) {
		this.jdbc = jdbc;
		this.token = token.getBytes(StandardCharsets.UTF_8);
	}

	record Holding(String playerId, long shares) {
	}

	record UserRow(UUID id, String username, String email, Instant createdAt, boolean signedIn, long credits,
			long shares, List<Holding> holdings) {
	}

	record Overview(int users, int withEmail, long credits, long shares, List<UserRow> rows) {
	}

	record WaitRow(String email, String country, String wouldSpend, Integer amountEur, boolean signedIn, String source, Instant createdAt) {
	}

	record Waiting(int total, List<WaitRow> rows) {
	}

	@GetMapping("waitlist")
	Waiting waitlist(@RequestHeader(value = "X-Admin-Token", required = false) String given) {
		if (token.length == 0 || given == null
				|| !MessageDigest.isEqual(token, given.getBytes(StandardCharsets.UTF_8))) {
			throw new ResponseStatusException(HttpStatus.NOT_FOUND);
		}
		List<WaitRow> rows = jdbc.sql("SELECT email, country, would_spend, amount_eur, user_id IS NOT NULL, source, created_at FROM waitlist ORDER BY created_at DESC")
				.query((rs, i) -> new WaitRow(rs.getString(1), rs.getString(2), rs.getString(3), (Integer) rs.getObject(4), rs.getBoolean(5), rs.getString(6), rs.getTimestamp(7).toInstant()))
				.list();
		return new Waiting(rows.size(), rows);
	}

	@GetMapping("users")
	Overview users(@RequestHeader(value = "X-Admin-Token", required = false) String given) {
		if (token.length == 0 || given == null
				|| !MessageDigest.isEqual(token, given.getBytes(StandardCharsets.UTF_8))) {
			throw new ResponseStatusException(HttpStatus.NOT_FOUND);
		}
		Map<UUID, UserRow> rows = new LinkedHashMap<>();
		jdbc.sql("""
				SELECT u.id, u.username, c.email, u.created_at,
				       coalesce((SELECT sum(b.balance) FROM account_balances b
				                 WHERE b.asset_id = :credits
				                   AND b.account_id IN (w.account_id, w.escrow_account_id)), 0)
				FROM users u
				JOIN wallets w ON w.user_id = u.id
				LEFT JOIN credentials c ON c.user_id = u.id
				ORDER BY u.created_at DESC""").param("credits", CREDITS).query(rs -> {
			UUID id = rs.getObject(1, UUID.class);
			String email = rs.getString(3);
			rows.put(id, new UserRow(id, rs.getString(2), email, rs.getTimestamp(4).toInstant(), email != null,
					rs.getLong(5), 0, new ArrayList<>()));
		});
		Map<UUID, List<Holding>> held = new LinkedHashMap<>();
		jdbc.sql("""
				SELECT w.user_id, s.player_id, sum(b.balance)
				FROM wallets w
				JOIN account_balances b ON b.account_id IN (w.account_id, w.escrow_account_id)
				JOIN shares s ON s.share_id = b.asset_id
				WHERE b.balance > 0
				GROUP BY w.user_id, s.player_id
				ORDER BY 3 DESC""").query(rs -> {
			held.computeIfAbsent(rs.getObject(1, UUID.class), k -> new ArrayList<>())
					.add(new Holding(rs.getString(2), rs.getLong(3)));
		});
		List<UserRow> out = new ArrayList<>();
		long credits = 0;
		long shares = 0;
		int withEmail = 0;
		for (UserRow r : rows.values()) {
			List<Holding> h = held.getOrDefault(r.id(), List.of());
			long n = h.stream().mapToLong(Holding::shares).sum();
			out.add(new UserRow(r.id(), r.username(), r.email(), r.createdAt(), r.signedIn(), r.credits(), n, h));
			credits += r.credits();
			shares += n;
			withEmail += r.signedIn() ? 1 : 0;
		}
		return new Overview(out.size(), withEmail, credits, shares, out);
	}
}
