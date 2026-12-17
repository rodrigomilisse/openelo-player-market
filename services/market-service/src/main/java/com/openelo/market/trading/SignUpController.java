package com.openelo.market.trading;

import java.util.UUID;

import com.openelo.market.pricing.Quoter;
import com.openelo.market.trading.banking.BankService;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("users")
class SignUpController {

	private final SignUp signUp;

	private final BankService bank;

	// The practice credits a play account starts with. The server grants them, once, at sign-up: the public API
	// has no deposit endpoint (Caddy refuses /bank/*), so a visitor cannot hand themselves more.
	private final long playStartCredits;

	SignUpController(SignUp signUp, BankService bank, @Value("${openelo.play.start-credits:10000}") long playStartCredits) {
		this.signUp = signUp;
		this.bank = bank;
		this.playStartCredits = playStartCredits;
	}

	record SignUpRequest(String owner) {
	}

	record SignUpResponse(UUID userId) {
	}

	@PostMapping
	@ResponseStatus(HttpStatus.CREATED)
	SignUpResponse create(@RequestBody SignUpRequest request) {
		var userId = signUp.signUp(request.owner());
		if ("play".equals(request.owner())) {
			bank.deposit(userId, Math.multiplyExact(playStartCredits, Quoter.CREDIT_UNIT));
		}
		return new SignUpResponse(userId.value());
	}
}
