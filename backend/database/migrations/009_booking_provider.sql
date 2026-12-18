-- Pin the provider at booking, including zero-charge offers. Existing bookings stay on Stripe.
ALTER TABLE reservations
  ADD COLUMN booking_provider text NOT NULL DEFAULT 'stripe'
    CHECK (booking_provider IN ('stripe', 'cashfree_sandbox')),
  ADD COLUMN booking_fee_minor integer CHECK (booking_fee_minor BETWEEN 0 AND list_price_minor);

ALTER TABLE payout_transfers
  ALTER COLUMN stripe_account_id DROP NOT NULL,
  ADD COLUMN cashfree_vendor_id text,
  ADD CONSTRAINT one_transfer_destination CHECK (num_nonnulls(stripe_account_id,cashfree_vendor_id) = 1);
