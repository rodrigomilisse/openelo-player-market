-- The platform's own ledger accounts must survive a restart, or the dividend pool would start empty
-- every time the service boots. 'treasury' is where play credits come from (deposits) and go back to;
-- 'dividend-pool' collects every mint and trade fee and pays them out as dividends.
CREATE TABLE platform_accounts (
	name VARCHAR(40) PRIMARY KEY,
	account_id UUID NOT NULL REFERENCES accounts(id)
);

-- Email and password sign-in (ADR-0022, phase 1, built into market-service for the beta).
-- Passwords are stored only as BCrypt hashes; a session token is stored only as its SHA-256.
CREATE TABLE credentials (
	user_id UUID PRIMARY KEY REFERENCES users(id),
	email VARCHAR(254) NOT NULL,
	password_hash VARCHAR(100) NOT NULL,
	created_at TIMESTAMPTZ NOT NULL
);
CREATE UNIQUE INDEX credentials_email_idx ON credentials (lower(email));

CREATE TABLE sessions (
	token_hash CHAR(64) PRIMARY KEY,
	user_id UUID NOT NULL REFERENCES users(id),
	created_at TIMESTAMPTZ NOT NULL,
	expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX sessions_user_idx ON sessions (user_id);

-- Dividends (ADR-0019/0020, simplified): one run per UTC day, one ledger transaction paying every holder.
CREATE TABLE dividend_runs (
	day DATE PRIMARY KEY,
	pool BIGINT NOT NULL,
	payout BIGINT NOT NULL,
	paid BIGINT NOT NULL,
	total_weight DOUBLE PRECISION NOT NULL,
	holders INT NOT NULL,
	created_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE dividend_payments (
	id UUID PRIMARY KEY REFERENCES market_transactions(id)
);

CREATE TABLE dividend_payouts (
	day DATE NOT NULL REFERENCES dividend_runs(day),
	user_id UUID NOT NULL REFERENCES users(id),
	share_id UUID NOT NULL,
	player_id VARCHAR(200) NOT NULL,
	shares BIGINT NOT NULL,
	amount BIGINT NOT NULL,
	PRIMARY KEY (day, user_id, share_id)
);
CREATE INDEX dividend_payouts_user_idx ON dividend_payouts (user_id, day DESC);
