# Phase 7 stories

## PARK-011 — First ten bookings free

As a driver, I want my first ten bookings to be free so that I can try
ParkMate without an upfront charge.

Acceptance criteria:

- The first ten bookings per driver are created as confirmed reservations with a zero customer charge.
- The promotion counter is serialized per driver, so concurrent requests cannot allocate more than ten free bookings.
- A free booking stores the original listing price separately so the host can still receive the normal amount after the session completes.
- A cancelled free booking still consumes one promotional booking.
- Bookings after the first ten use the normal Stripe PaymentIntent flow.

## PARK-012 — Tiered cancellation refunds

As a driver, I want a predictable refund when I cancel early enough.

Acceptance criteria:

- At least four hours before start: 100% refund.
- At least three hours before start: 75% refund.
- At least two hours before start: 50% refund.
- At least one hour before start: 25% refund.
- Less than one hour before start: cancellation is rejected.
- Refunds are calculated in minor currency units and rounded down.
- Stripe refunds use an idempotency key and are recorded locally for retry and webhook reconciliation.
- Full and partial refunds update the local payment state appropriately.

Implementation notes:

- Free bookings are platform-funded; hosts receive the listing amount less any configured platform fee after session completion.
- A payment that is still processing cannot be cancelled by this flow until its state is resolved.
- Stripe refund webhooks are handled for later status changes.

Validation:

- Backend lint, build, and unit tests pass.
- Frontend lint and production build pass.
