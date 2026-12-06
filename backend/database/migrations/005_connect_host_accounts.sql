ALTER TABLE users
  ADD COLUMN stripe_connect_account_id text UNIQUE,
  ADD COLUMN stripe_connect_status text NOT NULL DEFAULT 'NOT_STARTED',
  ADD COLUMN stripe_connect_transfers_status text,
  ADD COLUMN stripe_connect_payouts_status text,
  ADD COLUMN stripe_connect_requirements_due jsonb NOT NULL DEFAULT '[]'::jsonb;

CREATE INDEX users_connect_status_idx
  ON users (role, stripe_connect_status);
