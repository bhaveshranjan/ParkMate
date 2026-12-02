# Phase 5 stories

## PARK-009 — Driver and host web experience

As a driver or host, I want a usable web experience so that I can discover spaces, publish availability, and start a reservation without calling the API manually.

Acceptance criteria:

- Drivers can search published spaces by city and space type.
- Drivers can inspect live free intervals for a selected date.
- Drivers can choose a short duration and create an idempotent reservation hold.
- Authenticated users can register, sign in, and sign out from the Next.js app.
- Hosts can create and publish apartment, office, driveway, garage, or other listings.
- Hosts can replace a listing's recurring availability window.
- Drivers can create a Stripe PaymentIntent and complete checkout with Stripe Payment Element when a publishable key is configured.
- Payment confirmation remains webhook-driven; the browser never marks a reservation confirmed by itself.
- The UI works responsively on desktop and mobile layouts.

API additions:

```text
GET /api/spaces?city=...&spaceType=...
PUT /api/spaces/:spaceId/availability
```

Implementation commit: `d5fc2aa feat(phase-5): add driver and host web MVP`

## Deferred frontend decisions

- Map provider and geocoding/autocomplete.
- Reservation history and host listing management screens.
- Photos and object storage.
- Stripe Connect onboarding and host payouts.
