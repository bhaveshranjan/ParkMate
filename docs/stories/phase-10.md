# Phase 10 stories

## PARK-017 — PostgreSQL integration verification

As an operator, I want the migrated database and reservation API tested
against the real PostGIS PostgreSQL service.

Acceptance criteria:

- Docker PostgreSQL and pgAdmin start from the repository compose file.
- All migrations apply successfully and are idempotent.
- The e2e suite covers listing creation, publishing, free booking creation,
  idempotency, overlap protection, cancellation, and availability recovery.

## PARK-018 — Integration defects fixed from real database execution

Acceptance criteria:

- Conditional timestamp parameters are explicitly typed for PostgreSQL.
- Cancellation locks only the reservation row when payment is an optional
  outer join.
- Unit, e2e, lint, and production build checks pass after the fixes.

Verification on the local Docker PostgreSQL service:

- `npm run db:migrate` passed.
- `npm run test:e2e` passed: 1 file, 5 tests.
- `npm test` passed: 4 files, 17 tests.
- Backend and frontend lint/build checks passed.

Stripe PaymentIntent, refund, and Connect transfer flows still require a
configured Stripe sandbox key and a running CLI webhook forwarder for live
provider verification.
