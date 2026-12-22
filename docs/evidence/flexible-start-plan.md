# Flexible starts · plan recorded before implementation

22 December 2026 · Starting point [4cce667](https://github.com/bhaveshranjan/ParkMate/tree/4cce667)

## Problem and scope

A host offers 09:00–09:30. A 20-minute stay starting at 09:05 leaves two five-minute fragments. Neither can be booked under the ten-minute minimum. If the driver volunteers to move five minutes, the same stay could leave one usable gap. This is a capacity hypothesis. Actual demand and driver willingness must be measured separately.

- Keep the original start unless the driver explicitly picks an alternative.
- Stay inside the selected day's single open interval. No crossing other bookings, no change in length, no past starts. Count only whole minutes.
- Minimise minutes left in fragments shorter than ten minutes. Then minimise movement, then prefer the earlier option. Suppress a suggestion if there is no improvement.
- Show both host and driver outcomes in a repeatable example, then use the same rule in the real time picker. The server remains responsible for booking validation.
- Measure every valid start with 10, 20, 30 or 60 minute stays in windows of 10 through 120 minutes. Use a fixed five-minute tolerance and compare with leaving the request untouched. Include ties and zero-gain cases in the denominator. Report movements as well as gains.
- Independently verify the suggested result by marking one-minute cells and counting contiguous runs. Cover boundary seconds, end-of-day transitions, zero tolerance, invalid inputs and exact fits.

## Model and tool decision

The release session reports gpt-6.3-astra with xhigh effort. This setting is already active. Reserve the reasoning work for the interval objective, time boundaries, counterexamples and verifying the release across systems. Use deterministic Node tests and a generated report for repeated calculations, Git for change history, and direct browser checks for the interaction. No additional model calls are necessary to classify the synthetic examples. This plan records today's approach without attributing intent to earlier settings.

## Acceptance checks

A suggested move must strictly increase usable capacity. Demonstrate the effect on an example, reproduce it in the listing picker, show the no-gain case, and make no actual reservation in the hosted system. Run the clean database, payment and browser checks. Document failures and verified outcomes.
