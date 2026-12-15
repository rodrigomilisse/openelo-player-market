package com.openelo.market.auth;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.openelo.market.common.Id;
import com.openelo.market.trading.SignUp;
import com.openelo.market.pricing.Quoter;
import com.openelo.market.trading.banking.BankService;

// Email and password accounts (ADR-0022 phase 1, built into market-service for the beta).
// A password is stored as a BCrypt hash; a session token only as its SHA-256, so a database
// leak gives neither. Play accounts without credentials keep working as before.
@Service
public class AccountService {

	public static final Duration SESSION_LIFE = Duration.ofDays(30);

	private static final Pattern EMAIL = Pattern.compile("^[^@\\s]{1,64}@[^@\\s]+\\.[^@\\s]{2,}$");

	private static final int MAX_FAILS = 10;

	private static final Duration LOCKOUT = Duration.ofMinutes(15);

	public record Session(UUID userId, String email) {
	}

	public record Opened(UUID userId, String email, String token) {
	}

	private final JdbcClient jdbc;

	private final SignUp signUp;

	private final BankService bank;

	private final com.openelo.market.mail.Mailer mailer;

	private final long playStartCredits;

	private final BCryptPasswordEncoder encoder = new BCryptPasswordEncoder(11);

	private final SecureRandom random = new SecureRandom();

	private final String decoyHash = encoder.encode("not-a-real-password");

	// email -> {failures, lockedUntil, lastFailure} in epoch ms; in memory, which is enough for a single instance.
	// Failures older than LOCKOUT are forgotten, so the map can't grow without end.
	private final Map<String, long[]> failures = new ConcurrentHashMap<>();

	private static final int FORGET_ABOVE = 10_000;

	AccountService(JdbcClient jdbc, SignUp signUp, BankService bank, com.openelo.market.mail.Mailer mailer,
			@Value("${openelo.play.start-credits:1000}") long playStartCredits) {
		this.jdbc = jdbc;
		this.signUp = signUp;
		this.bank = bank;
		this.mailer = mailer;
		this.playStartCredits = playStartCredits;
	}

	/**
	 * Creates the account. With linkUserId the anonymous play account keeps its credits and shares. One transaction,
	 * so a failed sign-up (the same email at the same moment) leaves no half-made play account behind.
	 */
	@Transactional
	public Opened signUp(String rawEmail, String password, UUID linkUserId) {
		String email = normalise(rawEmail);
		if (password == null || password.length() < 10 || password.getBytes(StandardCharsets.UTF_8).length > 72) {
			throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "Use a password of 10 to 72 characters.");
		}
		if (password.equalsIgnoreCase(email)) {
			throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "The password can't be your email.");
		}
		if (emailTaken(email)) {
			throw new ResponseStatusException(HttpStatus.CONFLICT, "That email already has an account. Sign in instead.");
		}
		UUID userId;
		if (linkUserId != null) {
			if (!userExists(linkUserId)) {
				throw new ResponseStatusException(HttpStatus.NOT_FOUND, "No such play account.");
			}
			if (hasCredentials(linkUserId)) {
				throw new ResponseStatusException(HttpStatus.CONFLICT, "That play account already has a sign-in.");
			}
			userId = linkUserId;
		} else {
			Id<com.openelo.market.user.IUser> created = signUp.signUp("play");
			userId = created.value();
			bank.deposit(created, Math.multiplyExact(playStartCredits, Quoter.CREDIT_UNIT));
		}
		try {
			jdbc.sql("INSERT INTO credentials (user_id, email, password_hash, created_at) VALUES (:u, :e, :h, now())")
					.param("u", userId).param("e", email).param("h", encoder.encode(password)).update();
		} catch (DuplicateKeyException e) {
			throw new ResponseStatusException(HttpStatus.CONFLICT, "That email already has an account. Sign in instead.");
		}
		mailer.send(email, "Your OpenElo account", """
				Your OpenElo account is ready.

				You can sign in with this email on any device and keep your play credits, players and orders.

				Credits on the test market are play money with no value, and ratings are research ratings, not published ones. Nothing there is an offer of a financial product.

				If you did not create this account, you can ignore this message.
				""");
		return new Opened(userId, email, newSession(userId));
	}

	public Opened login(String rawEmail, String password) {
		String email = normalise(rawEmail);
		long[] state = failures.get(email);
		if (state != null && state[1] > System.currentTimeMillis()) {
			throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Too many tries. Wait a few minutes.");
		}
		Optional<Object[]> row = jdbc.sql("SELECT user_id, password_hash FROM credentials WHERE lower(email) = :e")
				.param("e", email).query((rs, i) -> new Object[] { rs.getObject(1, UUID.class), rs.getString(2) }).optional();
		boolean ok = encoder.matches(password == null ? "" : password, row.map(r -> (String) r[1]).orElse(decoyHash))
				&& row.isPresent();
		if (!ok) {
			long now = System.currentTimeMillis();
			if (failures.size() > FORGET_ABOVE) {
				failures.values().removeIf(f -> f[1] < now && f[2] < now - LOCKOUT.toMillis());
			}
			long[] s = failures.computeIfAbsent(email, k -> new long[3]);
			synchronized (s) {
				if (s[2] < now - LOCKOUT.toMillis()) {
					s[0] = 0; // the last failure was long ago: start counting again
				}
				s[2] = now;
				s[0]++;
				if (s[0] >= MAX_FAILS) {
					s[0] = 0;
					s[1] = now + LOCKOUT.toMillis();
				}
			}
			throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Wrong email or password.");
		}
		failures.remove(email);
		UUID userId = (UUID) row.get()[0];
		return new Opened(userId, email, newSession(userId));
	}

	public Optional<Session> session(String token) {
		if (token == null || token.isBlank()) {
			return Optional.empty();
		}
		return jdbc.sql("""
				SELECT s.user_id, c.email FROM sessions s JOIN credentials c ON c.user_id = s.user_id
				WHERE s.token_hash = :h AND s.expires_at > now()""").param("h", hash(token))
				.query((rs, i) -> new Session(rs.getObject(1, UUID.class), rs.getString(2))).optional();
	}

	public void logout(String token) {
		if (token != null) {
			jdbc.sql("DELETE FROM sessions WHERE token_hash = :h").param("h", hash(token)).update();
		}
	}

	public boolean hasCredentials(UUID userId) {
		return jdbc.sql("SELECT count(*) FROM credentials WHERE user_id = :u").param("u", userId).query(Long.class).single() > 0;
	}

	private boolean userExists(UUID userId) {
		return jdbc.sql("SELECT count(*) FROM users WHERE id = :u").param("u", userId).query(Long.class).single() > 0;
	}

	private boolean emailTaken(String email) {
		return jdbc.sql("SELECT count(*) FROM credentials WHERE lower(email) = :e").param("e", email).query(Long.class).single() > 0;
	}

	private String normalise(String raw) {
		String email = raw == null ? "" : raw.trim().toLowerCase();
		if (email.length() > 254 || !EMAIL.matcher(email).matches()) {
			throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "That doesn't look like an email address.");
		}
		return email;
	}

	private String newSession(UUID userId) {
		byte[] bytes = new byte[32];
		random.nextBytes(bytes);
		String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
		jdbc.sql("DELETE FROM sessions WHERE expires_at < now()").update();
		jdbc.sql("INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (:h, :u, now(), :x)")
				.param("h", hash(token)).param("u", userId).param("x", java.sql.Timestamp.from(Instant.now().plus(SESSION_LIFE))).update();
		return token;
	}

	private static String hash(String token) {
		try {
			return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8)));
		} catch (java.security.NoSuchAlgorithmException e) {
			throw new IllegalStateException(e);
		}
	}
}
