package com.openelo.market.trading.banking;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.openelo.market.common.Id;
import com.openelo.market.user.IUser;

// Deposit and withdraw have no limits and no sign-in check (the AuthFilter lets /bank/* through), so they are for
// development and tests only. The deployed play market grants its credits at sign-up and turns these off with
// OPENELO_BANK_ENABLED=false (infra/aws/compose.market.yml), as well as Caddy refusing /api/bank/*.
@RestController
@RequestMapping("bank")
@ConditionalOnProperty(name = "openelo.bank.enabled", havingValue = "true", matchIfMissing = true)
public class BankController {

	BankService bankService;

	BankController(BankService bankService) {
		this.bankService = bankService;
	}

	record BankRequest(Id<IUser> userId, long amount) {
	}

	@PostMapping("deposit")
	@ResponseStatus(HttpStatus.CREATED)
	public void deposit(@RequestBody BankRequest request) {
		bankService.deposit(request.userId, request.amount);
	}

	@PostMapping("withdraw")
	@ResponseStatus(HttpStatus.CREATED)
	public void withdraw(@RequestBody BankRequest request) {
		bankService.withdraw(request.userId, request.amount);
	}
}
