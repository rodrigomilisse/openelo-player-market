package com.openelo.market;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;

// With openelo.bank.enabled=false (the deployed play market) nobody can hand an account more credits.
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = "openelo.bank.enabled=false")
class BankSwitchTests {

	private final HttpClient http = HttpClient.newHttpClient();

	@LocalServerPort
	int port;

	@Test
	void depositAndWithdrawAreGoneWhenSwitchedOff() throws Exception {
		String user = http.send(post("/users", "{\"owner\":\"play\"}"), HttpResponse.BodyHandlers.ofString())
				.body().replaceAll(".*\"userId\":\"([^\"]+)\".*", "$1");
		String body = "{\"userId\":\"" + user + "\",\"amount\":100000000}";
		assertEquals(404, http.send(post("/bank/deposit", body), HttpResponse.BodyHandlers.ofString()).statusCode());
		assertEquals(404, http.send(post("/bank/withdraw", body), HttpResponse.BodyHandlers.ofString()).statusCode());
	}

	private HttpRequest post(String path, String body) {
		return HttpRequest.newBuilder(URI.create("http://localhost:" + port + path)).header("Content-Type", "application/json")
				.POST(HttpRequest.BodyPublishers.ofString(body)).build();
	}
}
