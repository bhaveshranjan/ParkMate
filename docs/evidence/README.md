# ParkMate · Codex Evidence Pack

**Bhavesh Ranjan · Solo project · 29 November–22 December 2026**

[Interactive demo](https://parkmate-web-br.vercel.app/#demo) · [Application source](https://github.com/bhaveshranjan/ParkMate/tree/c65878c55edba533bacc257b488d8945849e7369) · [Verified CI run](https://github.com/bhaveshranjan/ParkMate/actions/runs/51002444356) · [Daily model records](session-summary.csv)

## 24 December · Interactive catalogue and gate checks

[Explore 12 demo spaces](https://parkmate-web-br.vercel.app/demo) · [Application commit](https://github.com/bhaveshranjan/ParkMate/commit/f6487b6698fe9c6898d22a808d25f4e12884cc06) · [Passing checks](https://github.com/bhaveshranjan/ParkMate/actions/runs/51516243368)

Switch between the driver and owner in one tab. Choose a 20-minute stay, simulate a blocked bay and compare prices for other spaces at the same time. The catalogue is fictional. It does not add inventory, ratings or reservations to the server.

For the signed-in path, [the visit scenarios](../../scripts/visit-scenarios.mjs) exercise a one-off closure, a conflicting hold, delegated entry and exit, permission revocation and delay alerts using isolated test accounts. The release passed 30 API unit tests, five integration tests and 17 frontend tests. [Reproduction steps and limits](owner-driver.md) include the two-hour exit grace period and the distinction between a practice relocation and a real support request.

## Follow-up release · 23 December

The [owner and driver walkthrough](owner-driver.md) documents the next development cycle, including a reproduced timing defect and new end-to-end checks. Earlier figures below describe the 22 December release.

## Start with the flexible arrival test

Open the [planner](https://parkmate-web-br.vercel.app/planner). A five-minute shift turns two unusable gaps into a ten-minute slot without reducing the driver's stay. In an [isolated API test](../../scripts/check-two-drivers.mjs), another driver actually booked that slot. Two independent calculations agreed across **17,444 synthetic requests**. [Inspect the method, limits and screenshots](validation.md).

## Try a twenty-minute gap

A host has a gap from 09:30 to 09:50, then another opening at 10:40. A driver needs 20 minutes. ParkMate offers the earlier opening for ₹20 at an illustrative ₹60/hour. Increase the duration to an hour and the picker must skip to the later opening. The sample uses synthetic data. The deployed search and authenticated booking path use PostgreSQL.

This is the central product decision. Preserve short, usable gaps while preventing two drivers from occupying the same space. The [frontend tests](../../frontend/test/sample.test.mjs) compare every sample start and duration with the application picker. The [API tests](../../backend/test/app.e2e-spec.ts) check the separate server-side guarantee.

## Eight stages of the work

These are the project's labels for its development stages. Tasks are paraphrased from the development history and cross-referenced to the artifacts. The letters refer to the recorded settings below.

| Stage | What the developer asked for and what Codex did | Evidence |
| --- | --- | --- |
| 1 · Understand | Explore how to share apartment and office parking for short stays. Identify the driver and host requirements before implementing the UI. **A** | [PARK-001 and 002](../stories/phase-1.md) |
| 2 · Plan | Break the product into incremental stories. Separate identity, published inventory, booking holds and payment state. **A** | [Story archive](../stories) · [First delivery notes](https://github.com/bhaveshranjan/ParkMate/commit/1d0e6c251dbb0e651ef528a07fe3634babee0ee0) |
| 3 · Design | Give the database the final say on conflicts. Model recurring hours, exceptions, geographic coordinates and half-open reservation ranges. **A** | [Data model](../architecture.md) · [First migration](../../backend/database/migrations/001_initial_booking_schema.sql) |
| 4 · Build | Implement availability, authenticated host and driver flows and payment handling. Adapt the experience to INR and IST. **A, B** | [Gaps](https://github.com/bhaveshranjan/ParkMate/commit/b5b123ba7ece173740969b21975ee9d278b1e092) · [Web app](https://github.com/bhaveshranjan/ParkMate/commit/d5fc2aadc29f64f23be705d8dcda1814a281069e) · [India changes](https://github.com/bhaveshranjan/ParkMate/commit/093ad54f7dd27c374fa0f06568cdeabdc9948f55) |
| 5 · Test | Run migrations and integration scenarios against PostGIS. Add a deterministic comparison against a minute-based reference and race two drivers for one slot. **A, C** | [Original integration report](../stories/phase-10.md) · [200 schedules](../../backend/src/modules/availability/availability.service.spec.ts) · [Conflict test](../../backend/test/app.e2e-spec.ts) |
| 6 · Review and debug | Investigate an apparently disabled booking button and a location that disappeared in searches. Test the fixes in the browser. **B, C** | [Next open slot](https://github.com/bhaveshranjan/ParkMate/commit/a0227a19c48dc7673114aef5af93dd027cbafdd2) · [Aliases and race coverage](https://github.com/bhaveshranjan/ParkMate/commit/8aed147ff18441d0f95a6ee5346f4b017bf60286) |
| 7 · Deploy | Integrate GitHub, Vercel and Supabase. Test deployment URLs, check connection health and compare staged source files with the preview before promotion. **B, C** | [Deployment fix](https://github.com/bhaveshranjan/ParkMate/commit/568dd1ad45b6230fbb4ba50653220a426ed58c46) · [API health](https://parkmate-api-br.vercel.app/api/health) · [Desktop capture](ParkMate-live.jpg) |
| 8 · Automate | Schedule host-transfer checks. Add GitHub Actions and a single command for clean database checks, simulated providers and builds. **B, C** | [Scheduled job](../../backend/vercel.json) · [CI workflow](../../.github/workflows/verify.yml) · [Verification script](../../scripts/verify.sh) · [Public smoke test](../../scripts/smoke.mjs) |

## Model and effort evidence

The original ParkMate development session contains **64 unique turn records**. The [CSV](session-summary.csv) groups their UTC date, recorded model identifier and effort. A separate session covers the release audit and implementation on 22 December. It is excluded from the 64. Turn counts include planning and follow-up questions. They do not measure tokens, cost or engineering quality.

| Setting | Recorded activity | Assessment of fit |
| --- | --- | --- |
| **A** · `gpt-5.6-luna` · high · 55 turns | 29 Nov–17 Dec. Initial architecture, gap calculations, reservation holds, refund tiers, integration tests and India-specific setup. | Multiple state transitions interact. The work needed checks for boundary times, role ownership and database conflicts. Some simple follow-ups retained high effort and could have used less. |
| **B** · `gpt-6.3-astra` · medium · 9 turns | 17–18 Dec. Deployment integration, booking-button investigation, driver-flow corrections and payment-provider comparison. | Reproducible browser steps and deployment results made focused iterations practical. The payment change still needed independent tests before release. |
| **C** · `gpt-6.3-astra` · high · separate release session | 22 Dec. Compared GitHub and local versions, validated migration 009, added concurrency checks, tested the application and coordinated both deployments. | The public code and the newer payment logic differed. The change crossed two services and a shared database, so separate clean builds, simulations and staged health checks were appropriate. |

**How these records were assembled.** The development session's recorded settings were deduplicated by turn identifier and matched to project tasks. Only the aggregate fields above are published. The descriptions of fit are retrospective. The settings alone cannot establish why every choice was made or whether it was manual. The project does not claim an experiment comparing model costs or accuracy.

## Three examples of developer direction and verification

### An unavailable day looked like a broken button

The developer reported that the booking button did nothing. The listing opened on Mondays and the original picker defaulted to today. Codex inspected the driver journey, selected the earliest future slot, limited durations to valid options and preserved the selection through sign-in. [Four booking tests](../../frontend/test/booking.test.mjs) cover elapsed starts, gaps, ordering and year rollover.

### A typo hid the only published listing

A search for either Bangalore or Bengaluru initially gave no results. The stored city used a third spelling. Codex added an [alias table](../../backend/src/modules/spaces/location.ts) and parameterised SQL. The read path presents the canonical city without rewriting host records. After release, Bangalore, Bengaluru and BLR each returned one matching record. The ten-minute quote at ₹56/hour was ₹9.34 before offers, consistent with rounding up to the next paisa.

### The payment offer changed between versions

The original [story](../stories/phase-7.md) described ten free bookings. The later [pricing change](https://github.com/bhaveshranjan/ParkMate/commit/122e0e1f1b8a566dc7e7ddd81c81c36e906f34b8) caps each qualifying discount at ₹50. The release retained Stripe test mode. It added a [provider and fee migration](../../backend/database/migrations/009_booking_provider.sql) and tested the optional Cashfree integration with a simulated gateway. At ₹100 before offers, a qualifying booking costs ₹50. At the default 5% fee the host share is ₹95. These are policy examples, not results of bank transfers.

## Release verification · 22 December 2026

| Check | Result |
| --- | --- |
| Clean installs, lint and builds | Both packages passed locally and in [GitHub Actions](https://github.com/bhaveshranjan/ParkMate/actions/runs/51002444356) |
| API unit tests | 30 passed, including one test checking 200 seeded schedules |
| API and PostGIS integration | 5 passed, including HTTP 201 and 409 in the two-driver race |
| Frontend | 10 tests passed, including the sample-to-picker comparison and flexible starts |
| Two-driver journey | A second driver booked the newly available ten minutes. Both cancellations restored the original window. [CI run](https://github.com/bhaveshranjan/ParkMate/actions/runs/51002444356) |
| Payment simulations | Host transfers and Cashfree passed on a disposable local database |
| Deployment | Both staged builds passed checks before traffic moved. Public smoke test confirmed CORS, database health, matching city results and four ordered intervals on the first listing |
| Browser | Tested booking and cancellation in the example, city changes, public listing lookup and a ten-minute quote. [Desktop](ParkMate-live.jpg) · [Mobile](ParkMate-mobile.jpg) |

The initial API preview lacked production-only environment settings and could not start. The production domains stayed on the previous version while the production builds were tested separately. The staged API returned a healthy database status before promotion. No production credentials were copied into preview environments.

The flexible-start release changed the frontend only. Its 26 staged source files matched the application commit. The homepage and planner returned HTTP 200 before promotion. The public Bengaluru picker retained the ₹18.67 quote for 20 minutes before and after accepting 09:00 instead of 09:05. At 16:50, the picker required an explicit change to ten minutes for a 17:00 close. The recalculated quote was ₹9.34. No hosted reservation was made.

## Limits and next validation

One published listing was present at verification time. The original homepage example offers three fixed scenarios. The 24 December catalogue expands the browser-only walkthrough to 12 spaces. No live bank transfer or real-world parking fulfilment is claimed. The latest release check used simulated provider calls, not a new hosted card payment. A [short driver and host study](validation.md) is designed but has no independent results yet.
