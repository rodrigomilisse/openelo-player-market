package com.openelo.market.mail;

import java.util.Map;
import java.util.regex.Pattern;

import com.openelo.market.auth.AccountService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

// The real-money launch interest list. Public, one POST: an email and a country, saved once per address. The
// answer is the same whether or not the address was already there, so the form can't be used to probe the list.
@RestController
@RequestMapping("waitlist")
class WaitlistController {

	private static final Pattern EMAIL = Pattern.compile("^[^@\\s]{1,64}@[^@\\s]+\\.[^@\\s]{2,}$");

	private static final java.util.Set<String> ANSWERS = java.util.Set.of("yes", "maybe", "no");

	private final JdbcClient jdbc;

	private final Mailer mailer;

	private final AccountService accounts;

	WaitlistController(JdbcClient jdbc, Mailer mailer, AccountService accounts) {
		this.jdbc = jdbc;
		this.mailer = mailer;
		this.accounts = accounts;
	}

	record Entry(String email, String country, String source, String wouldSpend, Integer amount) {
	}

	// The address in the form (the app prefills a signed-in person's account email, and they may change it). Signed
	// in, the entry is also tied to the account, and a blank address falls back to the account's email.
	@PostMapping
	ResponseEntity<Map<String, Object>> join(@RequestBody Entry entry,
			@CookieValue(name = "openelo_session", required = false) String token) {
		var session = accounts.session(token);
		String raw = entry.email() != null && !entry.email().isBlank() ? entry.email() : session.map(AccountService.Session::email).orElse(null);
		String email = raw == null ? "" : raw.trim().toLowerCase();
		String country = entry.country() == null ? "" : entry.country().trim();
		if (email.length() > 254 || !EMAIL.matcher(email).matches()) {
			throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "That doesn't look like an email address.");
		}
		if (country.isEmpty() || country.length() > 80) {
			throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "Tell us which country you are in.");
		}
		String spend = entry.wouldSpend() == null ? "maybe" : entry.wouldSpend().trim().toLowerCase();
		if (!ANSWERS.contains(spend)) {
			throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "Answer yes, maybe or no.");
		}
		Integer amount = "no".equals(spend) || entry.amount() == null ? null : Math.max(0, Math.min(1_000_000, entry.amount()));
		String source = entry.source() == null || entry.source().isBlank() ? "app" : entry.source().trim();
		int added = jdbc.sql("""
				INSERT INTO waitlist (email, country, would_spend, amount_eur, user_id, source)
				VALUES (:e, :c, :w, :a, :u, :s)
				ON CONFLICT (lower(email)) DO NOTHING""").param("e", email).param("c", country).param("w", spend)
				.param("a", amount).param("u", session.map(AccountService.Session::userId).orElse(null))
				.param("s", source.substring(0, Math.min(40, source.length()))).update();
		if (added == 1) {
			String how = "no".equals(spend) ? "You told us you would not spend real money, so we will not write unless that changes."
					: amount == null ? "You said you might spend real money." : "You said you might spend about %d euros.".formatted(amount);
			mailer.send(email, "You are on the OpenElo list", """
					Thanks for your interest in OpenElo.

					We have your email and country (%s). %s

					We will write to you once when the real-money market opens in your country, and not before.

					The market you can try today runs on play credits with no value. Nothing there is an offer of a financial product.

					If you did not ask for this, ignore this message. You will not hear from us again.
					""".formatted(country, how));
		}
		return ResponseEntity.status(HttpStatus.CREATED).header("Cache-Control", "no-store").body(Map.of("ok", true));
	}
}
