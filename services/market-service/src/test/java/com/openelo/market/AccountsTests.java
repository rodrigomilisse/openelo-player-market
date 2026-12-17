package com.openelo.market;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

// Email and password accounts, over HTTP. Needs the local Postgres and Redis like the other
// integration tests. Each run uses fresh emails.
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class AccountsTests {

	private static final JsonMapper JSON = JsonMapper.builder().build();

	private final HttpClient http = HttpClient.newHttpClient();

	@LocalServerPort
	int port;

	private HttpResponse<String> send(String method, String path, String body, String cookie) throws Exception {
		HttpRequest.Builder request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + path))
				.header("Content-Type", "application/json");
		if (cookie != null) {
			request.header("Cookie", cookie);
		}
		request.method(method, body == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(body));
		return http.send(request.build(), HttpResponse.BodyHandlers.ofString());
	}

	private static String cookieOf(HttpResponse<String> response) {
		String header = response.headers().firstValue("Set-Cookie").orElseThrow();
		assertTrue(header.contains("HttpOnly") && header.contains("SameSite=Lax"), header);
		return header.split(";")[0];
	}

	@Test
	void signUpSignInAndOutWithEmailAndPassword() throws Exception {
		String email = "fan-" + UUID.randomUUID() + "@example.com";
		var created = send("POST", "/auth/signup", "{\"email\":\"" + email + "\",\"password\":\"correct horse battery\"}", null);
		assertEquals(201, created.statusCode(), created.body());
		String cookie = cookieOf(created);
		String userId = JSON.readTree(created.body()).get("userId").asString();

		JsonNode session = JSON.readTree(send("GET", "/auth/session", null, cookie).body());
		assertTrue(session.get("signedIn").asBoolean());
		assertEquals(userId, session.get("userId").asString());
		assertFalse(JSON.readTree(send("GET", "/auth/session", null, null).body()).get("signedIn").asBoolean());
		assertEquals(10_000L * 1000, JSON.readTree(send("GET", "/users/" + userId + "/balances", null, null).body())
				.get("available").get("00000000-0000-0000-0000-000000000000").asLong(), "a new account starts with 10,000 credits");

		assertEquals(409, send("POST", "/auth/signup", "{\"email\":\"" + email.toUpperCase() + "\",\"password\":\"another long one\"}", null).statusCode());
		assertEquals(422, send("POST", "/auth/signup", "{\"email\":\"x" + email + "\",\"password\":\"short\"}", null).statusCode());
		assertEquals(401, send("POST", "/auth/login", "{\"email\":\"" + email + "\",\"password\":\"wrong wrong wrong\"}", null).statusCode());

		var login = send("POST", "/auth/login", "{\"email\":\"" + email + "\",\"password\":\"correct horse battery\"}", null);
		assertEquals(200, login.statusCode());
		assertEquals(204, send("POST", "/auth/logout", null, cookieOf(login)).statusCode());
		assertFalse(JSON.readTree(send("GET", "/auth/session", null, cookieOf(login)).body()).get("signedIn").asBoolean(), "logout ends the session");
	}

	@Test
	void aPlayAccountKeepsItsMoneyWhenItGetsASignIn() throws Exception {
		String play = JSON.readTree(send("POST", "/users", "{\"owner\":\"play\"}", null).body()).get("userId").asString();
		String email = "link-" + UUID.randomUUID() + "@example.com";
		var linked = send("POST", "/auth/signup", "{\"email\":\"" + email + "\",\"password\":\"correct horse battery\",\"userId\":\"" + play + "\"}", null);
		assertEquals(201, linked.statusCode(), linked.body());
		assertEquals(play, JSON.readTree(linked.body()).get("userId").asString());
		assertEquals(409, send("POST", "/auth/signup", "{\"email\":\"b" + email + "\",\"password\":\"correct horse battery\",\"userId\":\"" + play + "\"}", null).statusCode(),
				"one sign-in per account");
	}

	@Test
	void anAccountWithASignInOnlyAcceptsItsOwnSession() throws Exception {
		String email = "own-" + UUID.randomUUID() + "@example.com";
		var created = send("POST", "/auth/signup", "{\"email\":\"" + email + "\",\"password\":\"correct horse battery\"}", null);
		String cookie = cookieOf(created);
		String userId = JSON.readTree(created.body()).get("userId").asString();
		String other = JSON.readTree(send("POST", "/users", "{\"owner\":\"play\"}", null).body()).get("userId").asString();
		String player = "acct-player-" + UUID.randomUUID();
		String share = JSON.readTree(send("POST", "/curve/shares", "{\"playerId\":\"" + player + "\"}", null).body()).get("shareId").asString();
		String mint = "{\"userId\":\"" + userId + "\",\"shareAmount\":1,\"playerShare\":\"" + share + "\"}";

		assertEquals(401, send("POST", "/curve/mint", mint, null).statusCode(), "no cookie");
		assertEquals(401, send("PUT", "/users/" + userId + "/watchlist/" + player, null, null).statusCode(), "no cookie, id in the path");
		var otherSession = cookieOf(send("POST", "/auth/signup", "{\"email\":\"o" + email + "\",\"password\":\"correct horse battery\"}", null));
		assertEquals(401, send("POST", "/curve/mint", mint, otherSession).statusCode(), "someone else's cookie");
		assertTrue(send("POST", "/curve/mint", mint, cookie).statusCode() < 300, "own cookie");
		// an account without a sign-in is open, as before
		assertTrue(send("POST", "/curve/mint", "{\"userId\":\"" + other + "\",\"shareAmount\":1,\"playerShare\":\"" + share + "\"}", null).statusCode() < 300);
	}

	@Test
	void feesFillThePoolAndDividendsAreReadable() throws Exception {
		JsonNode before = JSON.readTree(send("GET", "/dividends/pool", null, null).body());
		String email = "pool-" + UUID.randomUUID() + "@example.com";
		var created = send("POST", "/auth/signup", "{\"email\":\"" + email + "\",\"password\":\"correct horse battery\"}", null);
		String cookie = cookieOf(created);
		String userId = JSON.readTree(created.body()).get("userId").asString();
		String share = JSON.readTree(send("POST", "/curve/shares", "{\"playerId\":\"pool-player-" + UUID.randomUUID() + "\"}", null).body()).get("shareId").asString();
		assertTrue(send("POST", "/curve/mint", "{\"userId\":\"" + userId + "\",\"shareAmount\":5,\"playerShare\":\"" + share + "\"}", cookie).statusCode() < 300);
		JsonNode after = JSON.readTree(send("GET", "/dividends/pool", null, null).body());
		assertTrue(after.get("balance").asDouble() > before.get("balance").asDouble(), "the mint fee went to the pool");
		assertEquals(0.0035, after.get("dailyRate").asDouble());
		JsonNode mine = JSON.readTree(send("GET", "/users/" + userId + "/dividends", null, null).body());
		assertEquals(0.0, mine.get("totalPaid").asDouble());
	}
}
