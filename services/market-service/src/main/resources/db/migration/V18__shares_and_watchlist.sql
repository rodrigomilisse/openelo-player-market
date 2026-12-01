-- ADR-0021 A1.1: a share knows its player. share_id is the share's pool account (ShareService);
-- player_id is rating-service's public id ("<slug>-<number>"), so the market and the ratings join
-- on it. A player is listed at most once.
CREATE TABLE shares (
	share_id UUID PRIMARY KEY REFERENCES accounts(id),
	player_id VARCHAR(200) NOT NULL UNIQUE,
	listed_at TIMESTAMPTZ NOT NULL
);

-- ADR-0021 A1.7: the players a user follows. Not money; kept here until a user-data service exists.
CREATE TABLE watchlist (
	user_id UUID NOT NULL REFERENCES users(id),
	player_id VARCHAR(200) NOT NULL,
	added_at TIMESTAMPTZ NOT NULL,
	PRIMARY KEY (user_id, player_id)
);

-- a user's orders, newest first
CREATE INDEX limit_orders_user_idx ON limit_orders (user_id, created_at DESC);
-- the book of one share
CREATE INDEX limit_orders_share_idx ON limit_orders (share_id, side, limit_price);
-- a share's trades and mints in time order
CREATE INDEX market_transactions_ledger_idx ON market_transactions (ledger_transaction_id);
CREATE INDEX postings_asset_idx ON postings (asset_id);
