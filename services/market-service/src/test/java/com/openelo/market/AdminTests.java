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

// The owner's user list: hidden without the token, and shows email, credits and shares with it.
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = "openelo.admin-token=test-admin-token")
class AdminTests {

	private static final JsonMapper JSON = JsonMapper.builder().build();

	private final HttpClient http = HttpClient.newHttpClient();

	@LocalServerPort
	int port;

	private HttpResponse<String> get(String token) throws Exception {
		HttpRequest.Builder r = HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/admin/users"));
		if (token != null) {
			r.header("X-Admin-Token", token);
		}
		return http.send(r.build(), HttpResponse.BodyHandlers.ofString());
	}

	@Test
	void needsTheTokenAndListsEmailAndCredits() throws Exception {
		String email = "admin-check-" + UUID.randomUUID() + "@example.com";
		var created = http.send(HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/auth/signup"))
				.header("Content-Type", "application/json")
				.POST(HttpRequest.BodyPublishers.ofString("{\"email\":\"" + email + "\",\"password\":\"correct horse battery\"}")).build(),
				HttpResponse.BodyHandlers.ofString());
		assertEquals(201, created.statusCode(), created.body());

		assertEquals(404, get(null).statusCode());
		assertEquals(404, get("wrong").statusCode());

		var ok = get("test-admin-token");
		assertEquals(200, ok.statusCode(), ok.body());
		JsonNode all = JSON.readTree(ok.body());
		JsonNode row = null;
		for (JsonNode r : all.get("rows")) {
			if (email.equals(r.get("email").asString())) {
				row = r;
			}
		}
		assertTrue(row != null, "the new account is listed");
		assertEquals(10_000L * 1000, row.get("credits").asLong());
		assertTrue(row.get("signedIn").asBoolean());
		assertTrue(all.get("users").asInt() >= 1);
	}
}
