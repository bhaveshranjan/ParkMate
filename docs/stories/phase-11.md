# Phase 11 stories

## PARK-019 — Stripe sandbox webhook verification

As an operator, I want the local payment webhook path verified against Stripe
test mode without making live-mode calls.

Verification:

- Backend and frontend contain test-mode keys.
- Stripe CLI test-mode listener connected using the configured test key.
- `payment_intent.requires_action` was delivered to
  `/api/payments/webhooks/stripe` and acknowledged with HTTP 200.
- The listener accepted the valid transfer event set:
  `transfer.created`, `transfer.updated`, and `transfer.reversed`.

## PARK-020 — Correct transfer lifecycle mapping

Acceptance criteria:

- The application does not subscribe to invalid `transfer.paid` or
  `transfer.failed` event names.
- `transfer.created` records the platform-to-connected-account transfer as
  paid in the local payout ledger.
- `transfer.reversed` records the local transfer as failed for retry/review.

Sandbox limitation:

- This Stripe account requires a browser 3DS challenge for the test card.
  CLI-only confirmation reaches `requires_action`, so a full succeeded-payment
  and refund run must be completed through the browser Payment Element or a
  sandbox configuration that does not require the challenge.

Validation:

- Backend unit tests: 17 passed.
- Backend e2e tests: 5 passed against Docker PostgreSQL.
- Backend and frontend lint/build checks passed.
