ALTER TYPE payment_status ADD VALUE IF NOT EXISTS 'PARTIALLY_REFUNDED';

ALTER TABLE reservations
  ADD COLUMN is_free_booking boolean NOT NULL DEFAULT false,
  ADD COLUMN list_price_minor integer NOT NULL DEFAULT 0
    CHECK (list_price_minor >= 0),
  ADD COLUMN cancellation_refund_percent smallint
    CHECK (cancellation_refund_percent BETWEEN 0 AND 100),
  ADD COLUMN cancellation_refund_amount_minor integer
    CHECK (cancellation_refund_amount_minor >= 0),
  ADD COLUMN cancelled_at timestamptz;

UPDATE reservations
SET list_price_minor = price_minor
WHERE list_price_minor = 0 AND price_minor > 0;

CREATE INDEX reservations_driver_free_booking_idx
  ON reservations (driver_id, is_free_booking, created_at);

CREATE TABLE payment_refunds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_id uuid NOT NULL UNIQUE REFERENCES reservations(id),
  payment_id uuid NOT NULL REFERENCES payments(id),
  provider_refund_id text UNIQUE,
  amount_minor integer NOT NULL CHECK (amount_minor > 0),
  refund_percent smallint NOT NULL CHECK (refund_percent BETWEEN 0 AND 100),
  status text NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'SUCCEEDED', 'FAILED')),
  failure_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

CREATE INDEX payment_refunds_status_idx
  ON payment_refunds (status, updated_at);
