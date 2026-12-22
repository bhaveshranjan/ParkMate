# How ParkMate reserves an interval

```mermaid
flowchart LR
  Visitor --> Web[Next.js on Vercel]
  Web --> Example[Browser-only sample schedules]
  Web -->|HTTPS and JWT| API[NestJS on Vercel]
  API -->|SQL| DB[(PostgreSQL and PostGIS)]
  API -->|Test checkout| Stripe[Stripe test mode]
  Stripe -->|Signed webhook| API
  API -. Optional sandbox .-> Cashfree[Cashfree]
  Cron[Authenticated daily job] --> API
```

## What happens when two drivers choose the same space?

The client shows open time from the host's recurring hours and date exceptions. It skips elapsed starts and filters out durations that would run through the next occupied interval. The server checks the requested range again. Two requests can still pass that check at the same time.

PostgreSQL resolves the race with a [GiST exclusion constraint](../backend/database/migrations/001_initial_booking_schema.sql). Two active bookings for the same space cannot overlap. For example, a stay ending at 10:30 can sit next to one starting at 10:30. A second request for 10:30–10:40 conflicts. The [integration suite](../backend/test/app.e2e-spec.ts) races two drivers, checks for HTTP 201 and 409, then books the adjacent interval.

```mermaid
erDiagram
  USERS ||--o{ PARKING_SPACES : hosts
  PARKING_SPACES ||--o{ AVAILABILITY_WINDOWS : offers
  PARKING_SPACES ||--o{ RESERVATIONS : receives
  USERS ||--o{ RESERVATIONS : makes
  RESERVATIONS ||--o| PAYMENTS : charges
  RESERVATIONS ||--o| PAYMENT_REFUNDS : refunds
  RESERVATIONS ||--o| PAYOUT_TRANSFERS : settles
```

## A voluntary change of start time

The [interactive planner](../frontend/src/app/planner/page.tsx) and the listing picker use one [interval function](../frontend/src/lib/booking.ts). The picker clips availability to future whole minutes in the selected IST day. It evaluates at most eleven candidate starts within five minutes of the original. It ignores solutions outside the opening, keeps the stay length fixed and minimises time in fragments shorter than ten minutes. The driver chooses whether to accept. The API still sees an ordinary requested interval and revalidates it. The [two-driver check](../scripts/check-two-drivers.mjs) covers this boundary.

## Pricing and recovery

- The transaction locks the driver's row while counting qualifying offers. Prices are in minor currency units. The service rounds fractional paise up for the stay and rounds partial refunds down. See the [policy](../backend/src/modules/reservations/booking-policy.ts).
- A zero-charge reservation can confirm immediately. A paid stay starts with a ten-minute hold. The API validates provider events and expires stale holds. The browser can resume a held checkout.
- A repeated idempotency key with a different space or time receives a conflict. A matching retry can recover the existing reservation. The database remains authoritative if bookings change while a driver is signing in.
- Refund tiers for eligible bookings are 100% at four hours or more, then 75%, 50% and 25% at three, two and one hour respectively. Under one hour, normal cancellation is unavailable.
- The [daily transfer job](../backend/vercel.json) checks eligible stays. The server validates the cron request and payment provider before release. Simulation results do not establish that a host received funds.

## Boundaries and trade-offs

The hosted API uses the Supabase Postgres connection. The web app calls the API, and only the API has database access. The client uses a bearer token in local storage. Moving sessions to hardened HTTP-only cookies with a corresponding cross-origin design is follow-up work before real use.

Location search uses a small alias dictionary, case-insensitive substrings and an exact postal code. It returns at most 50 results. It does not rank by driving distance. The sample schedules let visitors test exact fits while the hosted inventory is sparse. They never appear as published supply.
