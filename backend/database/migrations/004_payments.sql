ALTER TYPE reservation_status ADD VALUE IF NOT EXISTS 'PAYMENT_REVIEW';

CREATE TYPE payment_status AS ENUM (
  'REQUIRES_PAYMENT_METHOD',
  'REQUIRES_ACTION',
  'PROCESSING',
  'SUCCEEDED',
  'FAILED',
  'CANCELED',
  'REFUNDED'
);

CREATE TABLE payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_id uuid NOT NULL UNIQUE REFERENCES reservations(id),
  payer_id uuid NOT NULL REFERENCES users(id),
  provider text NOT NULL,
  provider_payment_id text UNIQUE,
  amount_minor integer NOT NULL CHECK (amount_minor > 0),
  currency_code char(3) NOT NULL CHECK (currency_code ~ '^[A-Z]{3}$'),
  status payment_status NOT NULL DEFAULT 'REQUIRES_PAYMENT_METHOD',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX payments_payer_idx
  ON payments (payer_id, created_at DESC);

CREATE TABLE payment_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL,
  provider_event_id text NOT NULL UNIQUE,
  event_type text NOT NULL,
  payload jsonb NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now()
);
