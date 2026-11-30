# Phase 4 stories

## PARK-007 — Payment intent creation

As a driver, I want to start payment for an active reservation hold so that the reservation can become confirmed only after the payment provider verifies success.

Acceptance criteria:

- A driver can create a payment intent only for their own active hold.
- The amount and currency come from the reservation snapshot, not from the client request.
- Stripe idempotency protects retries from creating duplicate payment intents.
- Payment records are stored separately from reservation records.
- Stripe credentials are required; an unconfigured environment returns `503` instead of confirming a reservation.

## PARK-008 — Verified payment webhooks

As the platform, I want to process signed provider events so that payment status is driven by Stripe rather than by a browser response.

Acceptance criteria:

- Stripe webhook signatures are verified using the raw request body.
- Provider event IDs are stored and deduplicated.
- `payment_intent.succeeded` changes a live hold to `CONFIRMED`.
- Payment failure and cancellation move a hold to `PAYMENT_FAILED`.
- A payment that arrives after the hold expires moves the reservation to `PAYMENT_REVIEW` rather than silently confirming it.

API:

```text
POST /api/reservations/:reservationId/payment-intent
POST /api/payments/webhooks/stripe
```

Implementation commit: `3b1e05c feat(phase-4): add Stripe payment boundary`

## Deferred payment decisions

- Stripe Connect account onboarding for hosts.
- Destination charges, platform fees, and payouts.
- Refund policy and refund webhooks.
- Tax/VAT treatment by country.
- Customer payment-method storage and recurring payments.
