package com.openelo.market;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.net.http.HttpResponse;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;

import tools.jackson.databind.JsonNode;

// The owner's user list: hidden without the token, and shows email, credits and shares with it.
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = "openelo.admin-token=test-admin-token")
class AdminTests extends HttpTest {

	private HttpResponse<String> users(String token) throws Exception {
		return send("GET", "/admin/users", null, "X-Admin-Token", token);
	}

	@Test
	void needsTheTokenAndListsEmailAndCredits() throws Exception {
		String email = "admin-check-" + UUID.randomUUID() + "@example.com";
		var created = send("POST", "/auth/signup", "{\"email\":\"" + email + "\",\"password\":\"correct horse battery\"}");
		assertEquals(201, created.statusCode(), created.body());

		assertEquals(404, users(null).statusCode());
		assertEquals(404, users("wrong").statusCode());

		var ok = users("test-admin-token");
		assertEquals(200, ok.statusCode(), ok.body());
		JsonNode all = JSON.readTree(ok.body());
		JsonNode row = null;
		for (JsonNode r : all.get("rows")) {
			if (email.equals(r.get("email").asString())) {
				row = r;
			}
		}
		assertTrue(row != null, "the new account is listed");
		assertEquals(1_000L * 1000, row.get("credits").asLong());
		assertTrue(row.get("signedIn").asBoolean());
		assertTrue(all.get("users").asInt() >= 1);
	}
}
