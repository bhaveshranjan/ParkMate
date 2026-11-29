# Phase 3 stories

## PARK-005 — Temporary reservation holds

As a driver, I want to hold a published parking space for a precise time range so that another driver cannot take it while I complete the next step.

Acceptance criteria:

- Only authenticated users can create holds.
- Holds support arbitrary start and end timestamps rather than fixed slots.
- Holds are valid for ten minutes.
- Expired holds are released before another hold is created.
- Active holds, confirmed reservations, and active reservations cannot overlap.
- The database remains the final overlap protection under concurrent requests.
- A repeated request with the same `Idempotency-Key` returns the original hold.
- The price is snapshotted at hold creation and prorated for the requested duration.

## PARK-006 — Reservation cancellation

As a driver, I want to cancel my hold so that the space becomes available again.

Acceptance criteria:

- Drivers can list their reservations.
- Drivers can cancel their own active holds.
- Cancellation immediately releases the reserved interval.
- Admins can cancel reservations across users.
- A cancelled reservation cannot be cancelled again.

API:

```text
POST /api/reservations/holds
GET  /api/reservations/mine
POST /api/reservations/:reservationId/cancel
```

Implementation commit: `99e826b feat(phase-3): add reservation holds and cancellation`

## Payment boundary

The reservation flow intentionally stops at `HOLD`. A payment provider has not been called, and the API does not claim that payment succeeded. The next payment story should add a provider adapter, signed webhooks, confirmation transitions, refunds, and a cancellation policy before changing holds to `CONFIRMED`.
