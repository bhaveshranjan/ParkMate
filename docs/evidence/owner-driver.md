# From public search to a verified visit

23 December 2026 · [Implementation and regressions](https://github.com/bhaveshranjan/ParkMate/commit/bd50572c017639e74a78ebaf9411a5dee06fea3c) · [Try the planner](https://parkmate-web-br.vercel.app/planner)

The starting point was a simulated usability review of three owner and three driver perspectives. The aim was to preserve the useful short-stay behaviour without requiring owners to expose precise entrances or drivers to accept unannounced changes. These scenarios test behaviour. They do not measure customer adoption.

## Public checks without an account

1. On the [planner](https://parkmate-web-br.vercel.app/planner), select Fixed at 09:05, then 30 minutes. The original build moved the arrival back to 09:00. The new build keeps 09:05 and explains the conflict. Reset and set five minutes between cars. A 20-minute stay now leaves too little time to fit another car. You can limit moves to earlier starts and choose a tolerance from zero to ten minutes.
2. In [search](https://parkmate-web-br.vercel.app/#find), select a date, time, vehicle and duration. Try Bengaluru. Cards show a coarse area, price and any verified ratings. Use the map to mark a destination and sort by approximate straight-line distance. Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The search and booking controls both honour Fixed, earlier-only and minute limits. Unknown vehicle size is explained separately. A coarse check suppresses pins far outside Bengaluru and warns about the mismatch without editing the listing. The same coarse check covers Mumbai, Delhi, Gurugram, Chennai and Kolkata. A host can correct the pin in Your spaces. This does not verify a real address. Rounded positions cannot be used as precise directions. Identically positioned markers may overlap, so the list remains available.
3. Compare one occupied hour at ₹60/hour to two hours across 20 days using the calculator. At the default 5% commission, the estimates are ₹57 per hour and ₹2,280 per month. Utilisation is an input. Recorded fees in the dashboard reflect transfer records, while the booking line estimates the fee before transfer.

## Reproduce a complete visit locally

Use the local setup in the [README](../../README.md) and two separate browser profiles. Use fictitious details only.

- **Host.** Publish a bay and set weekly shifts, blocked dates, a handover buffer, largest supported vehicle, coarse neighbourhood and an optional JPEG, PNG or WebP. The browser re-encodes the image as a small JPEG. Keep identifiers out of the public name, neighbourhood and photograph. The exact street, entrance and arrival notes are private. Reopen Your spaces to pause and change hours. Future searches reflect the new schedule. Existing reservations still apply.
- **Driver.** Search for the bay. Signed-in drivers see the server-calculated offer, amount due, last cancellation time and refund tiers. The hold rechecks the amount and availability. After confirmation, open Access, review & help for instructions.
- **Handover.** During the reservation, the driver declares the test plate and generates an entry code. The host checks the name and plate in person, refreshes the visit and confirms the code. The driver requests a separate exit code when leaving. The host checks the bay is clear before confirming. Codes are single-use, last five minutes at most and expire after five wrong attempts. Late departures are flagged when the visit is refreshed. An unclosed visit blocks the next check-in. There is no automatic penalty or registry verification.
- **Afterwards.** The driver can submit one public review after verified departure. Either participant can open a booking case, exchange messages and escalate to an administrator queue. Case creators and administrators can resolve it. The sandbox has no guaranteed staff response, live emergency service or automated claim settlement.

## Verification

[Visit scenarios](../../scripts/visit-scenarios.mjs) run through [the isolated test journey](../../scripts/check-two-drivers.mjs) as part of [the full suite](../../scripts/verify.sh). It checks privacy on both public routes, image validation and retrieval, pause and reopen, calendar edit conflicts, date closures, buffer enforcement, pricing changes, unrelated-account denial, early and duplicate reviews, code rejection and replay, an overdue visit, case replies and resolution. The fixture clock is adjusted only in a disposable local database. The [public check](../../scripts/smoke.mjs) reads public data without creating a user, booking or payment.

Both packages passed lint and builds locally, with 30 API unit tests, five API integration tests and 19 frontend tests. The original 17,444 synthetic comparisons use zero handover minutes. They should not be extrapolated to hosts with buffers. Neither scheduled transfers nor the local payment simulations prove a real bank payout.

## Repeat the office and gate scenarios

- In the [browser-only catalogue](https://parkmate-web-br.vercel.app/demo), request one hour, compare size and walking estimates, then switch roles to pause a listing or close an hour. Use the blocked-bay exercise to compare replacement fares. Reload to discard the scenario. The catalogue has no server booking or payment connection.
- For an authenticated test, apply migration 011 after 010. Add a one-off 11:00–12:00 closure. Review affected reservations before saving. Check handover warnings for adjacent reservations too. Existing bookings survive. Search covers the requested date plus seven days at the selected time and tolerance.
- Create another Host account on a disposable database. In Handover updates, copy its attendant ID. The original host can assign or revoke that ID on one confirmed visit. The current page remembers the last assigned ID until sign-out or reload. Every new assignment needs separate confirmation. Gate checks are limited to the booked visit, with two extra hours to verify a late exit. A delegate receives the booking time, bay name, driver name and declared plate when needed. Their gate assignment provides no account administration, booking changes, case access or private directions.
- Delay alerts refresh every 30 seconds while the signed-in page is visible. Optional silent browser alerts keep checking in a background tab when supported. The browser may throttle them. The backup button restores the booked time and length. This tab remembers the original vehicle and flexibility when storage is available. Other devices use their current preferences with a reminder to check them. An arriving driver can search for alternatives or request help in a case. Only the simulation moves a booking directly. Real-world dispatch, automated compensation, identity checks by a third party and push messages when the app is closed remain outside the sandbox.

The release was developed with Codex. No per-change effort setting was recorded. [Application history](https://github.com/bhaveshranjan/ParkMate/commits/main/) · [Regression tests](../../frontend/test/catalogue.test.mjs)

## Hosted access check

On Supabase with the dedicated server role, apply [the hosted grants](../../scripts/supabase-visit-access.sql) once after migration 010. This leaves browser roles without direct table access. Check search and the public review feed on the staged API before promotion because the health route alone does not test table permissions.
