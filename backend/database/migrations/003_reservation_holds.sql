ALTER TABLE parking_spaces
  ADD COLUMN currency_code char(3) NOT NULL DEFAULT 'EUR',
  ADD CONSTRAINT parking_spaces_currency_code_chk
    CHECK (currency_code ~ '^[A-Z]{3}$');

ALTER TABLE reservations
  ADD COLUMN idempotency_key text;

CREATE UNIQUE INDEX reservations_driver_idempotency_idx
  ON reservations (driver_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;
