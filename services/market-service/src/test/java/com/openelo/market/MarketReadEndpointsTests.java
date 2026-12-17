package com.openelo.market;

import static org.junit.jupiter.api.Assertions.assertEquals;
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

// The market read endpoints over the real flows: sign up, deposit, list a player's share, mint, and
// trade on the book, then read it all back. Like MarketServiceApplicationTests, it needs the local
// Postgres and Redis (infra/compose.yml). Each run lists a fresh player id, so runs do not collide.
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class MarketReadEndpointsTests {

	private static final JsonMapper JSON = JsonMapper.builder().build();

	private final HttpClient http = HttpClient.newHttpClient();

	@LocalServerPort
	int port;

	private HttpResponse<String> send(String method, String path, String body) throws Exception {
		HttpRequest.Builder request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + path))
				.header("Content-Type", "application/json");
		request.method(method, body == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(body));
		return http.send(request.build(), HttpResponse.BodyHandlers.ofString());
	}

	private JsonNode json(String method, String path, String body) throws Exception {
		HttpResponse<String> response = send(method, path, body);
		assertTrue(response.statusCode() < 300, method + " " + path + " -> " + response.statusCode() + " " + response.body());
		return response.body().isBlank() ? null : JSON.readTree(response.body());
	}

	private JsonNode get(String path) throws Exception {
		return json("GET", path, null);
	}

	private String signUp(String name) throws Exception {
		String user = json("POST", "/users", "{\"owner\":\"" + name + "\"}").get("userId").asString();
		json("POST", "/bank/deposit", "{\"userId\":\"" + user + "\",\"amount\":100000000}");
		return user;
	}

	@Test
	void aPlayAccountStartsWithThousandCreditsGrantedByTheServer() throws Exception {
		String play = json("POST", "/users", "{\"owner\":\"play\"}").get("userId").asString();
		JsonNode available = get("/users/" + play + "/balances").get("available");
		assertEquals(10_000L * 1000, available.get("00000000-0000-0000-0000-000000000000").asLong(),
				"10,000 credits at sign-up, once");
		String other = json("POST", "/users", "{\"owner\":\"someone\"}").get("userId").asString();
		JsonNode none = get("/users/" + other + "/balances").get("available");
		assertTrue(none == null || none.size() == 0, "only a play account gets credits");
	}

	@Test
	void theMarketReadsBackWhatHappened() throws Exception {
		String player = "test-player-" + UUID.randomUUID();
		String seller = signUp("seller");
		String buyer = signUp("buyer");

		String share = json("POST", "/curve/shares", "{\"playerId\":\"" + player + "\"}").get("shareId").asString();
		assertEquals(share, json("POST", "/curve/shares", "{\"playerId\":\"" + player + "\"}").get("shareId").asString(),
				"a player is listed once");
		assertEquals(share, get("/market/players/" + player + "/share").get("shareId").asString());

		JsonNode quote = get("/curve/shares/" + share + "/quote?side=BUY&amount=5");
		long total = quote.get("total").asLong();
		assertEquals(total, quote.get("backing").asLong() + quote.get("revenue").asLong());
		double poolBefore = get("/dividends/pool").get("balance").asDouble();
		json("POST", "/curve/mint", "{\"userId\":\"" + seller + "\",\"shareAmount\":5,\"playerShare\":\"" + share + "\"}");
		assertEquals(poolBefore + total / 1000.0, get("/dividends/pool").get("balance").asDouble(), 1e-9,
				"every credit paid to mint goes to the dividend pool (ADR-0023)");
		assertEquals(5, get("/curve/shares/" + share + "/supply").get("supply").asLong());
		// no redemption: the curve never buys shares back, whatever the amount
		assertEquals(410, send("GET", "/curve/shares/" + share + "/quote?side=SELL&amount=1", null).statusCode());
		assertEquals(410, send("POST", "/curve/redeem",
				"{\"userId\":\"" + seller + "\",\"shareAmount\":1,\"playerShare\":\"" + share + "\"}").statusCode());

		json("POST", "/p2p/orders", "{\"userId\":\"" + seller + "\",\"playerShare\":\"" + share
				+ "\",\"side\":\"SELL\",\"shareAmount\":3,\"limitPrice\":120000}");
		json("POST", "/p2p/orders", "{\"userId\":\"" + buyer + "\",\"playerShare\":\"" + share
				+ "\",\"side\":\"BUY\",\"shareAmount\":1,\"limitPrice\":120000}");
		json("POST", "/p2p/orders", "{\"userId\":\"" + buyer + "\",\"playerShare\":\"" + share
				+ "\",\"side\":\"BUY\",\"shareAmount\":2,\"limitPrice\":90000}");

		JsonNode book = get("/market/shares/" + share + "/book");
		assertEquals(90000, book.get("bids").get(0).get("price").asLong());
		assertEquals(2, book.get("bids").get(0).get("shares").asLong());
		assertEquals(120000, book.get("asks").get(0).get("price").asLong());
		assertEquals(2, book.get("asks").get(0).get("shares").asLong(), "3 offered, 1 sold");

		JsonNode row = get("/market/shares?playerId=" + player).get(0);
		assertEquals(5, row.get("supply").asLong());
		assertEquals(120000, row.get("lastPrice").asLong());
		assertEquals(2, row.get("holders").asInt());
		long value = row.get("value").asLong();
		assertEquals(0, value % 250_000, "value is the cheapest resting sell × 250,000 (ADR-0023)");
		assertTrue(value >= 2_500_000, "never below a player nobody backs");

		JsonNode prices = get("/market/shares/" + share + "/prices");
		assertEquals("trade", prices.get(0).get("kind").asString());
		assertEquals("mint", prices.get(1).get("kind").asString());
		assertEquals(total / 5, prices.get(1).get("price").asLong());

		JsonNode orders = get("/users/" + seller + "/orders?status=open");
		assertEquals(1, orders.size());
		assertEquals(2, orders.get(0).get("remaining").asLong());
		assertEquals(1, get("/users/" + buyer + "/orders?status=filled").size());

		JsonNode activity = get("/users/" + seller + "/activity");
		assertEquals("trade", activity.get(0).get("kind").asString());
		assertEquals(-1, activity.get(0).get("shares").asLong());
		assertEquals(120000, activity.get(0).get("credits").asLong(), "the maker pays no fee");
		assertEquals("mint", activity.get(1).get("kind").asString());
		assertEquals("deposit", activity.get(2).get("kind").asString());

		JsonNode position = get("/users/" + seller + "/positions").get(0);
		assertEquals(4, position.get("shares").asLong());
		assertEquals(total - total / 5, position.get("cost").asLong(), "average cost: one of five sold");
		JsonNode bought = get("/users/" + buyer + "/positions").get(0);
		assertEquals(1, bought.get("shares").asLong());
		assertEquals(126000, bought.get("cost").asLong(), "price plus the 5% taker fee");

		assertEquals(204, send("PUT", "/users/" + buyer + "/watchlist/" + player, null).statusCode());
		assertEquals(204, send("PUT", "/users/" + buyer + "/watchlist/" + player, null).statusCode());
		assertEquals(1, get("/users/" + buyer + "/watchlist").size());
		assertEquals(204, send("DELETE", "/users/" + buyer + "/watchlist/" + player, null).statusCode());
		assertEquals(0, get("/users/" + buyer + "/watchlist").size());

		assertEquals(404, send("GET", "/market/shares/" + UUID.randomUUID() + "/book", null).statusCode());
		assertEquals(404, send("GET", "/users/" + UUID.randomUUID() + "/positions", null).statusCode());
		assertEquals(400, send("GET", "/curve/shares/" + share + "/quote?side=UP&amount=1", null).statusCode());
		JsonNode config = get("/market/config");
		assertEquals(1000, config.get("creditUnit").asLong());
		long first = config.get("firstMintPrice").asLong();
		assertTrue(first >= 10 && first <= 320_000 * 12 / 10,
				"between a player nobody backs and the whole market, plus fee and heat: " + first);
		assertEquals(250_000, config.get("valuePerUnit").asLong());
		assertEquals(80_000_000_000L, config.get("totalValue").asLong());
	}
}
