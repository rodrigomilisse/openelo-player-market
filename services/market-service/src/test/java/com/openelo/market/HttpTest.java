package com.openelo.market;

import static org.junit.jupiter.api.Assertions.assertTrue;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;

import org.springframework.boot.test.web.server.LocalServerPort;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

// What the HTTP integration tests share: a client for the service running on its random port. Each subclass carries
// its own @SpringBootTest. Like the service, they need the local Postgres and Redis (infra/compose.yml).
abstract class HttpTest {

	static final JsonMapper JSON = JsonMapper.builder().build();

	final HttpClient http = HttpClient.newHttpClient();

	@LocalServerPort
	int port;

	HttpResponse<String> send(String method, String path, String body) throws Exception {
		return send(method, path, body, null, null);
	}

	/** Sends a JSON request; the extra header is left out when its value is null. A null body sends none. */
	HttpResponse<String> send(String method, String path, String body, String header, String value) throws Exception {
		HttpRequest.Builder request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + path))
				.header("Content-Type", "application/json")
				.method(method, body == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(body));
		if (value != null) {
			request.header(header, value);
		}
		return http.send(request.build(), HttpResponse.BodyHandlers.ofString());
	}

	/** Sends a request that must succeed and reads its JSON answer (null when the answer is empty). */
	JsonNode json(String method, String path, String body) throws Exception {
		HttpResponse<String> response = send(method, path, body);
		assertTrue(response.statusCode() < 300, method + " " + path + " -> " + response.statusCode() + " " + response.body());
		return response.body().isBlank() ? null : JSON.readTree(response.body());
	}

	JsonNode get(String path) throws Exception {
		return json("GET", path, null);
	}
}
