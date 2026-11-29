# Phase 1 stories

## PARK-001 — Database foundation

As a developer, I want a local PostgreSQL/PostGIS database and a health endpoint so that the application has a reliable persistence foundation.

Acceptance criteria:

- PostgreSQL and PostGIS run through the project Docker Compose setup.
- Migrations are applied through `npm run db:migrate`.
- The schema supports apartment, office, driveway, garage, and other space types.
- A space can define recurring availability windows and date-specific exceptions.
- Reservations use half-open time ranges and prevent overlapping active holds/bookings at the database level.
- `GET /api/health` reports database availability.

Commit: `03755bc feat(phase-1): add database foundation and health check`

## PARK-002 — Flexible availability gaps

As a driver, I want to see every vacant interval inside a space owner's availability so that I can book short periods such as 10 or 20 minutes.

Acceptance criteria:

- Availability is expanded using the parking space's timezone.
- Active holds, confirmed reservations, and active reservations block time.
- Cancelled, expired, failed, completed, and disputed reservations do not block new availability.
- Overlapping reservations are treated as one blocked region.
- The API returns all remaining intervals without rounding them to fixed slots.
- The endpoint is available at `GET /api/spaces/:spaceId/availability?from=...&to=...`.

Commit: `b5b123b feat(phase-1): add flexible availability calculations`

## Follow-up stories

- PARK-003 — Create and edit parking-space listings.
- PARK-004 — Driver and host authentication and roles.
- PARK-005 — Reservation holds, payment confirmation, cancellation, and refunds.
- PARK-006 — Host dashboard and driver booking history.
