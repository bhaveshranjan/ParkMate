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

API:

```text
POST /api/connect/onboarding
GET  /api/connect/status
POST /api/connect/dashboard
```

Current marketplace assumption:

- Dashboard: Express (lightweight host dashboard)
- Fee collection: platform-managed pricing
- Negative balance liability: platform
- Charge pattern: destination charges as the default single-host marketplace flow
- Account configuration: recipient with Stripe balance transfers requested

Implementation commit: `1a182cc feat(phase-6): add Connect host onboarding`

## Deferred payment-routing decisions

- Whether the platform releases host funds immediately after a successful booking or holds funds until the parking session ends.
- Platform commission model and whether processing costs are absorbed or passed through.
- Destination charges versus separate charges and transfers if delivery-gated payout is required.
- Refund, dispute, transfer-reversal, tax, and Connect webhook workflows.
