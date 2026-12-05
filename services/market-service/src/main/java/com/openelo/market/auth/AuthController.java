package com.openelo.market.auth;

import java.time.Duration;
import java.util.Map;
import java.util.UUID;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("auth")
class AuthController {

	static final String COOKIE = "openelo_session";

	private final AccountService accounts;

	private final boolean secureCookie;

	AuthController(AccountService accounts, @Value("${openelo.auth.secure-cookie:true}") boolean secureCookie) {
		this.accounts = accounts;
		this.secureCookie = secureCookie;
	}

	record SignUpRequest(String email, String password, UUID userId) {
	}

	record LoginRequest(String email, String password) {
	}

	@PostMapping("signup")
	ResponseEntity<Map<String, Object>> signUp(@RequestBody SignUpRequest request) {
		var opened = accounts.signUp(request.email(), request.password(), request.userId());
		return opened(HttpStatus.CREATED, opened);
	}

	@PostMapping("login")
	ResponseEntity<Map<String, Object>> login(@RequestBody LoginRequest request) {
		return opened(HttpStatus.OK, accounts.login(request.email(), request.password()));
	}

	@GetMapping("session")
	ResponseEntity<Map<String, Object>> session(@CookieValue(name = COOKIE, required = false) String token) {
		var body = accounts.session(token).<Map<String, Object>>map(s -> Map.of("signedIn", true, "userId", s.userId(), "email", s.email()))
				.orElse(Map.of("signedIn", false));
		return ResponseEntity.ok().header(HttpHeaders.CACHE_CONTROL, "no-store").body(body);
	}

	@PostMapping("logout")
	ResponseEntity<Void> logout(@CookieValue(name = COOKIE, required = false) String token) {
		accounts.logout(token);
		return ResponseEntity.noContent().header(HttpHeaders.SET_COOKIE, cookie("", Duration.ZERO).toString())
				.header(HttpHeaders.CACHE_CONTROL, "no-store").build();
	}

	private ResponseEntity<Map<String, Object>> opened(HttpStatus status, AccountService.Opened opened) {
		return ResponseEntity.status(status).header(HttpHeaders.SET_COOKIE, cookie(opened.token(), AccountService.SESSION_LIFE).toString())
				.header(HttpHeaders.CACHE_CONTROL, "no-store").body(Map.of("userId", opened.userId(), "email", opened.email()));
	}

	// HttpOnly: scripts on the page can't read it. Lax: not sent on cross-site POSTs.
	private ResponseCookie cookie(String value, Duration life) {
		return ResponseCookie.from(COOKIE, value).httpOnly(true).secure(secureCookie).sameSite("Lax").path("/").maxAge(life).build();
	}
}
