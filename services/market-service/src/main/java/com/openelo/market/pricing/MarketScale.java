package com.openelo.market.pricing;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

// ADR-0023: the curve and heat are scaled by reference ÷ current, where current is the money in the
// market now and reference is one user's grant. When the market's money doubles, the slope and the heat
// per part halve, so the same share of the market's money on a player gives the same price at any size.
// Money changes only when someone joins (or withdraws), so that is when the factor changes.
@Component
public class MarketScale {

	private static final Object FACTORS = new Object();

	/** reference ÷ current, both in ledger units. With no money in the market yet, current = reference. */
	public record Factor(long reference, long current) {
	}

	private final MarketMoney money;

	private final long reference;

	MarketScale(MarketMoney money, @Value("${openelo.curve.reference-credits:10000}") long referenceCredits) {
		if (referenceCredits < 1) {
			throw new IllegalArgumentException("openelo.curve.reference-credits must be at least 1");
		}
		this.money = money;
		this.reference = Math.multiplyExact(referenceCredits, Curve.PRICE_UNIT);
	}

	// Read once per transaction, like the supply: every component of one quote must use the same factor
	// even if someone joins while the quote is being priced.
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
		long credits = money.creditsInMarket();
		return new Factor(reference, credits > 0 ? credits : reference);
	}
}
