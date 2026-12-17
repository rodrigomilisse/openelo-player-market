package com.openelo.market.pricing;

// backing is the base curve price, revenue the heat and the mint fee. With no redemption (ADR-0021)
// both go to the dividend pool (ADR-0023); the split is kept for quotes and history.
public record Quote(long backing, long revenue) {
}
