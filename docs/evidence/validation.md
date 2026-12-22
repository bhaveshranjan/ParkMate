# Can a small change in arrival make room for another driver?

[Try the planner](https://parkmate-web-br.vercel.app/planner) · [Plan recorded first](https://github.com/bhaveshranjan/ParkMate/commit/09a6c5d) · [Implementation](https://github.com/bhaveshranjan/ParkMate/commit/c65878c) · [Passing CI run](https://github.com/bhaveshranjan/ParkMate/actions/runs/51002444356)

## A repeatable example

The host is free from 09:00 to 09:30 IST. The minimum stay is ten minutes.

| First driver | Gaps left | Can a second driver stay for ten minutes? |
| --- | --- | --- |
| 09:05–09:25 | Five minutes on each side | No |
| 09:00–09:20 | Ten minutes after | Yes, at 09:20 |
| 09:10–09:30 | Ten minutes before | Yes, at 09:00 |

With five minutes of flexibility, both alternatives are equally good for availability and equally close. ParkMate picks the earlier start. Move the slider one minute to 09:06. The closest useful start becomes 09:10. Choose **Fixed** to keep the requested time. In the booking picker, a suggestion requires explicit acceptance. It cannot change the length, reserve the space or cross an unavailable interval.

[![Desktop comparison of arrivals and the ten-minute opening](ParkMate-planner.jpg)](https://parkmate-web-br.vercel.app/planner)

[Phone layout](ParkMate-planner-mobile.jpg) · [Picker algorithm](../../frontend/src/lib/booking.ts) · [Boundary tests](../../frontend/test/flex.test.mjs)

## From hypothesis to a database transaction

1. Before implementation the new regression could not import the missing planner function. The [plan](flexible-start-plan.md) specified the objective and comparison set first.
2. The [independent check](../../scripts/check-starts.mjs) marks occupied minute cells and scans free runs. It ranks candidates by usable time, movement and start time. The product code calculates lost minutes from the two edges. The checks compare the exact choice, displacement and gain for every case.
3. The [two-driver check](../../scripts/check-two-drivers.mjs) runs the built Nest API with validation and an isolated PostGIS database. A test host publishes a Bengaluru space. Two separate driver accounts use the API. The 09:05 baseline leaves no bookable interval. After cancellation, accepting 09:00 lets the second driver book 09:20. Both reservations confirm under the introductory discount. Cancelling them restores all 30 minutes. No external payment is involved.
4. A separate [race test](../../backend/test/app.e2e-spec.ts) requires exactly one successful request and one conflict for competing holds. Suggestions are advisory. Only the server can commit a reservation.

## Results on a finite set of schedules

For each window of 10 through 120 minutes, try every valid whole-minute start with each stay length below. Compare the requested arrival with an alternative no more than five minutes away in the same opening. Count every case equally, including exact fits. Bookable time is the sum of free runs of at least ten minutes.

| Stay | Valid starts | Improved | Additional bookable minutes |
| --- | ---: | ---: | ---: |
| 10 min | 6,216 | 1,773 | 9,020 |
| 20 min | 5,151 | 1,593 | 8,120 |
| 30 min | 4,186 | 1,413 | 7,220 |
| 60 min | 1,891 | 873 | 4,520 |
| **Total** | **17,444** | **5,652** | **28,880** |

The two implementations agreed in every case. **32.4%** of starts had a useful alternative. The other 11,792 stayed put. The median shift among useful alternatives was three minutes. If every suggestion were accepted, usable minutes in these separate scenarios would go from 1,095,560 to 1,124,440, a **2.64%** increase. The cases overlap. They cannot be combined into a real timetable. A recovered minute may lengthen an already usable gap without enabling another booking.

[Machine-readable results](start-results.json) include counts for each movement from zero to five minutes. Reproduce with Node 24 from the repository root.

```sh
node scripts/check-starts.mjs
node scripts/check-evidence.mjs
# After installing both packages, with Docker available
bash scripts/verify.sh
# Public endpoints, read only
node scripts/smoke.mjs
```

## Independent user check still needed

No field adoption or revenue is inferred. Use this short study with consenting adults. Participants can stop at any time. Use the sample only. Do not collect names, contact information, addresses or payment data.

- Ask a driver to find the first 20-minute stay in the [Bengaluru example](https://parkmate-web-br.vercel.app/#demo), state its price, reserve it and undo it. Then ask what changes with a 60-minute stay. Time from opening the example to the first correct answer. Record errors and whether help was needed.
- Show a host the 09:00–09:30 window and a 09:05–09:25 booking. Ask whether a second ten-minute booking fits. Then show the [planner](https://parkmate-web-br.vercel.app/planner) and ask what would have to change. Alternate which view appears first across participants to reduce ordering bias.
- Ask whether the driver would accept the move and why. Record a refusal as a valid preference. Report the number attempted, number successful without help, median completion time, errors and the number willing to shift. Separate driver and host observations. Use anonymous quotes only with explicit permission to publish.
- Use the results to prioritise the next change. Repeat the task after the fix, report any failures and disclose the sample size. Do not include trial runs by the developer in independent results.
