package com.openelo.market.dividends;

import java.util.ArrayList;

import com.openelo.market.ledger.Posting;
import com.openelo.market.trading.ATransaction;

import jakarta.persistence.Entity;
import jakarta.persistence.Table;

// One day's dividends: a single ledger transaction from the pool to every holder.
@Entity
@Table(name = "dividend_payments")
public class DividendPayment extends ATransaction<DividendPayment> {

	protected DividendPayment() {
	}

	DividendPayment(Iterable<Posting> payments) {
		this.postings = new ArrayList<>();
		payments.forEach(this.postings::add);
	}
}
