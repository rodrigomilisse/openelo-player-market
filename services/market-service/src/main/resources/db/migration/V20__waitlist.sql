-- Interest list for the real-money launch: who, where, whether they would spend real money and roughly how much,
-- and when they asked. Play money only until then. user_id is set when the person was signed in.
CREATE TABLE waitlist (
	id BIGSERIAL PRIMARY KEY,
	email VARCHAR(254) NOT NULL,
	country VARCHAR(80) NOT NULL,
	would_spend VARCHAR(10) NOT NULL DEFAULT 'maybe',
	amount_eur INTEGER,
	user_id UUID,
	source VARCHAR(40) NOT NULL DEFAULT 'app',
	created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX waitlist_email_idx ON waitlist (lower(email));
