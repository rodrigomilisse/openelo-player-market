package com.openelo.market.pricing;

import java.util.OptionalLong;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

// ADR-0023: the curve and heat are scaled by reference ÷ current, where current is the money in the
// market at the last dividend payout and reference is a public constant. When the market's money
// doubles, the slope and the heat per part halve, so the same share of the market's money on a player
// gives the same price at any size. The factor changes once a day, when a payout runs.
@Component
public class MarketScale {

	private static final Object FACTORS = new Object();

	/** reference ÷ current, both in ledger units. Before the first payout current = reference. */
	public record Factor(long reference, long current) {
	}

	private final MarketMoney money;

	private final long reference;

	MarketScale(MarketMoney money, @Value("${openelo.curve.reference-credits:1000000}") long referenceCredits) {
		if (referenceCredits < 1) {
			throw new IllegalArgumentException("openelo.curve.reference-credits must be at least 1");
		}
		this.money = money;
		this.reference = Math.multiplyExact(referenceCredits, Curve.PRICE_UNIT);
	}

	// Read once per transaction, like the supply: every component of one quote must use the same factor
	// even if a payout commits while the quote is being priced.
	public Factor factor() {
		if (!TransactionSynchronizationManager.isSynchronizationActive()) {
			return read();
		}
		if (!TransactionSynchronizationManager.hasResource(FACTORS)) {
			TransactionSynchronizationManager.bindResource(FACTORS, read());
			TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
				@Override
				public void afterCompletion(int status) {
					TransactionSynchronizationManager.unbindResource(FACTORS);
				}
			});
		}
		return (Factor) TransactionSynchronizationManager.getResource(FACTORS);
	}

	private Factor read() {
		OptionalLong current = money.creditsAtLastPayout();
		long credits = current.isPresent() && current.getAsLong() > 0 ? current.getAsLong() : reference;
		return new Factor(reference, credits);
	}
}
