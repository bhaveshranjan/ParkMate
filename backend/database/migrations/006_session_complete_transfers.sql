CREATE TABLE payout_transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_id uuid NOT NULL UNIQUE REFERENCES reservations(id),
  host_id uuid NOT NULL REFERENCES users(id),
  stripe_account_id text NOT NULL,
  provider_transfer_id text UNIQUE,
  amount_minor integer NOT NULL CHECK (amount_minor > 0),
  platform_fee_minor integer NOT NULL CHECK (platform_fee_minor >= 0),
  currency_code char(3) NOT NULL CHECK (currency_code ~ '^[A-Z]{3}$'),
  status text NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'PAID', 'FAILED')),
  failure_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz
);

CREATE INDEX payout_transfers_host_idx
  ON payout_transfers (host_id, created_at DESC);

CREATE INDEX payout_transfers_status_idx
  ON payout_transfers (status, updated_at);
