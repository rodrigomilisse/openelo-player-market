package com.openelo.market;

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;

// With openelo.bank.enabled=false (the deployed play market) nobody can hand an account more credits.
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = "openelo.bank.enabled=false")
class BankSwitchTests extends HttpTest {

	@Test
	void depositAndWithdrawAreGoneWhenSwitchedOff() throws Exception {
		String user = json("POST", "/users", "{\"owner\":\"play\"}").get("userId").asString();
		String body = "{\"userId\":\"" + user + "\",\"amount\":100000000}";
		assertEquals(404, send("POST", "/bank/deposit", body).statusCode());
		assertEquals(404, send("POST", "/bank/withdraw", body).statusCode());
	}
}
