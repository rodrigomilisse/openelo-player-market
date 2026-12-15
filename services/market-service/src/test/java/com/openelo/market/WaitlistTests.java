package com.openelo.market;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.net.http.HttpResponse;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.simple.JdbcClient;

// The real-money interest list, over HTTP. Needs the local Postgres and Redis like the other integration tests.
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class WaitlistTests extends HttpTest {

	@Autowired
	JdbcClient jdbc;

	private HttpResponse<String> join(String body) throws Exception {
		return send("POST", "/waitlist", body);
	}

	@Test
	void savesOncePerAddressAndRejectsBadInput() throws Exception {
		String email = "Fan-" + UUID.randomUUID() + "@Example.com";
		String body = "{\"email\":\"" + email + "\",\"country\":\"Portugal\",\"wouldSpend\":\"yes\",\"amount\":100,\"page\":\"/x\"}";
		assertEquals(201, join(body).statusCode());
		assertEquals(201, join(body).statusCode());
		long rows = jdbc.sql("SELECT count(*) FROM waitlist WHERE lower(email) = :e").param("e", email.toLowerCase())
				.query(Long.class).single();
		assertEquals(1, rows);
		assertEquals(422, join("{\"email\":\"a@b.co\",\"country\":\"PT\",\"wouldSpend\":\"sure\"}").statusCode());
		assertEquals(422, join("{\"email\":\"nope\",\"country\":\"Portugal\"}").statusCode());
		assertEquals(422, join("{\"email\":\"a@b.co\",\"country\":\"\"}").statusCode());
	}
}
