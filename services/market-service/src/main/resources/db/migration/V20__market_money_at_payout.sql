-- ADR-0023: the curve's slope and heat are scaled by the credits in the market at the last payout.
-- Each run records them: every credit ever issued by the treasury and not returned to it (wallets,
-- escrow, the dividend pool). Runs from before this column stay NULL and are skipped.
ALTER TABLE dividend_runs ADD COLUMN credits_in_market BIGINT;
