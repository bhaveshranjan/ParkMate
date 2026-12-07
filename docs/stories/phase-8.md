# Phase 8 stories

## PARK-013 — Driver reservation history

As a driver, I want to see my reservations and the refund available if I
cancel now.

Acceptance criteria:

- `GET /api/reservations/mine` returns reservation time, space, payment state,
  promotional status, and current cancellation eligibility.
- The cancellation preview uses the Phase 7 refund policy.
- Drivers can cancel eligible bookings from the web interface.
- The UI displays whether Stripe is processing a refund.
- The API remains the source of truth for the one-hour cancellation boundary.

## PARK-014 — Host reservation and earnings visibility

As a host, I want to see bookings for my spaces and the transfer state of my
earnings.

Acceptance criteria:

- `GET /api/reservations/host` returns only reservations for spaces owned by
  the authenticated host.
- `GET /api/host/earnings` returns recorded gross bookings, paid transfers,
  pending transfers, failed transfers, and platform fees.
- Host views use local payout transfer records and never infer paid state from
  a browser redirect.
- Admins can inspect the same read models across hosts.

Implementation notes:

- Connect readiness and transfer lifecycle remain owned by the Connect and
  payout modules.
- The host UI continues to link to Stripe’s Express dashboard for Stripe-side
  payout details.

Validation:

- Backend lint, build, and unit tests pass.
- Frontend lint and production build pass.
