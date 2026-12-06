# Phase 6 stories

## PARK-010 — Host Stripe Connect onboarding

As a host, I want to complete Stripe verification so that ParkMate can pay me for eligible parking bookings.

Acceptance criteria:

- Authenticated hosts can start Stripe Connect onboarding from the ParkMate dashboard.
- New connected accounts use Accounts v2 with an Express Dashboard and recipient configuration.
- Stripe transfer capability is requested without requesting unnecessary merchant card-payment capability.
- Existing hosts receive an account-update link instead of creating duplicate connected accounts.
- Hosts can inspect onboarding, transfer, payout, and outstanding-requirement status.
- Hosts can open the Stripe earnings dashboard only after transfer and payout capabilities are active.
- Connected account identifiers and readiness state are stored in PostgreSQL.
- Stripe secrets remain backend-only; onboarding links are single-use URLs returned only to the authenticated host.
- Confirmed reservations are completed after their end time and become eligible for host release.
- Host proceeds are transferred only after session completion using an idempotency key.
- Transfer records persist platform fee, host amount, provider transfer ID, and failure state.
- Failed transfers can be retried without creating duplicate transfers.

API:

```text
POST /api/connect/onboarding
GET  /api/connect/status
POST /api/connect/dashboard
POST /api/reservations/:reservationId/complete
POST /api/reservations/:reservationId/payout/retry
```

For local webhook testing, forward payment and transfer lifecycle events:

```bash
stripe listen \
  --events "payment_intent.succeeded,payment_intent.processing,payment_intent.payment_failed,payment_intent.canceled,payment_intent.requires_action,transfer.created,transfer.paid,transfer.failed,transfer.reversed" \
  --forward-to localhost:3001/api/payments/webhooks/stripe
```

Current marketplace assumption:

- Dashboard: Express (lightweight host dashboard)
- Fee collection: platform-managed pricing
- Negative balance liability: platform
- Charge pattern: separate charges and transfers for session-complete release
- Account configuration: recipient with Stripe balance transfers requested
- Platform fee: configurable with `PLATFORM_FEE_BPS`; default development value is `0`

Implementation commits:

- `1a182cc feat(phase-6): add Connect host onboarding`
- `2dff32e feat(phase-6): release host funds after sessions`

## Remaining payment-routing decisions

- Platform commission model and whether processing costs are absorbed or passed through.
- Refund, dispute, transfer-reversal, tax, and Connect webhook workflows.
