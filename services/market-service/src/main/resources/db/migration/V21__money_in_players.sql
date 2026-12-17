-- ADR-0023: the mint price is proportional to each player's share of the money in the market.
-- A mint records its player and the base credits paid (older mints stay NULL and are not counted).
ALTER TABLE mints ADD COLUMN share_id UUID, ADD COLUMN base_credits BIGINT;
CREATE INDEX mints_share_idx ON mints (share_id);

-- At every dividend payout: the money in the market and in each player that has any. Between payouts
-- a player's mint price reads these and the base credits minted into him since.
CREATE TABLE market_snapshots (
	taken_at TIMESTAMPTZ PRIMARY KEY,
	total_money BIGINT NOT NULL
);

CREATE TABLE player_money (
	taken_at TIMESTAMPTZ NOT NULL REFERENCES market_snapshots(taken_at),
	share_id UUID NOT NULL,
	money BIGINT NOT NULL,
	PRIMARY KEY (taken_at, share_id)
);
