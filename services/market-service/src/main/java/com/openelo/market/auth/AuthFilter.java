package com.openelo.market.auth;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ReadListener;
import jakarta.servlet.ServletException;
import jakarta.servlet.ServletInputStream;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import jakarta.servlet.http.HttpServletResponse;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

// A play account with no sign-in stays open: its id is the secret, as before. Once an account has
// an email and password, every write on its behalf needs that account's session cookie. The id is
// in the URL (users/{id}/...) or in the JSON body ("userId"); reads stay public.
@Component
class AuthFilter extends OncePerRequestFilter {

	private static final Set<String> READS = Set.of("GET", "HEAD", "OPTIONS");

	private static final Pattern USER_IN_PATH = Pattern.compile("^/users/([0-9a-fA-F-]{36})(/.*)?$");

	private static final int MAX_BODY = 64 * 1024;

	private static final JsonMapper JSON = JsonMapper.builder().build();

	private final AccountService accounts;

	AuthFilter(AccountService accounts) {
		this.accounts = accounts;
	}

	@Override
	protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
			throws ServletException, IOException {
		String path = request.getRequestURI();
		if (READS.contains(request.getMethod()) || path.startsWith("/auth/") || path.equals("/users") || path.equals("/waitlist") || path.startsWith("/dev/")
				|| path.startsWith("/bank/") || path.startsWith("/actuator")) {
			chain.doFilter(request, response);
			return;
		}
		byte[] body = request.getInputStream().readNBytes(MAX_BODY + 1);
		if (body.length > MAX_BODY) {
			response.sendError(HttpServletResponse.SC_REQUEST_ENTITY_TOO_LARGE);
			return;
		}
		UUID target = target(path, body);
		if (target != null && accounts.hasCredentials(target)) {
			var session = accounts.session(cookie(request));
			if (session.isEmpty() || !session.get().userId().equals(target)) {
				response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
				response.setContentType("application/json");
				response.getWriter().write("{\"error\":\"Sign in to use this account.\"}");
				return;
			}
		}
		chain.doFilter(new Replay(request, body), response);
	}

	private static UUID target(String path, byte[] body) {
		try {
			Matcher m = USER_IN_PATH.matcher(path);
			if (m.matches()) {
				return UUID.fromString(m.group(1));
			}
			if (body.length > 0) {
				JsonNode id = JSON.readTree(body).get("userId");
				if (id != null && id.isString()) {
					return UUID.fromString(id.asString());
				}
			}
		} catch (RuntimeException e) {
			// not JSON or not a UUID: the controller answers 400 as it always did
		}
		return null;
	}

	private static String cookie(HttpServletRequest request) {
		if (request.getCookies() != null) {
			for (Cookie c : request.getCookies()) {
				if (AuthController.COOKIE.equals(c.getName())) {
					return c.getValue();
				}
			}
		}
		return null;
	}

	// hands the body we already read on to the controller
	private static final class Replay extends HttpServletRequestWrapper {

		private final byte[] body;

		Replay(HttpServletRequest request, byte[] body) {
			super(request);
			this.body = body;
		}

		@Override
		public ServletInputStream getInputStream() {
			ByteArrayInputStream in = new ByteArrayInputStream(body);
			return new ServletInputStream() {
				@Override
				public int read() {
					return in.read();
				}

				@Override
				public boolean isFinished() {
					return in.available() == 0;
				}

				@Override
				public boolean isReady() {
					return true;
				}

				@Override
				public void setReadListener(ReadListener listener) {
				}
			};
		}

		@Override
		public java.io.BufferedReader getReader() {
			return new java.io.BufferedReader(new java.io.InputStreamReader(getInputStream(), java.nio.charset.StandardCharsets.UTF_8));
		}
	}
}
