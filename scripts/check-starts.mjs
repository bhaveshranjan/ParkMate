import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planStart } from '../frontend/src/lib/booking.ts';

// Independent reference model. Occupy one cell per minute, then scan free runs.
function capacity(width, start, length) {
  const taken = new Uint8Array(width);
  taken.fill(1, start, start + length);
  let run = 0,
    total = 0;
  for (let minute = 0; minute <= width; minute++) {
    if (minute < width && !taken[minute]) run++;
    else {
      if (run >= 10) total += run;
      run = 0;
    }
  }
  return total;
}
const flex = 5;
const rows = [];
for (const length of [10, 20, 30, 60]) {
  let cases = 0,
    moves = 0,
    before = 0,
    after = 0;
  const distances = [0, 0, 0, 0, 0, 0];
  for (let width = length; width <= 120; width++) {
    const choices = Array.from({ length: width - length + 1 }, (_, start) => ({
      start,
      available: capacity(width, start, length),
    }));
    for (const request of choices) {
      const distance = (option) => Math.abs(option.start - request.start);
      const [best] = choices
        .filter((option) => distance(option) <= flex)
        .sort(
          (a, b) =>
            b.available - a.available ||
            distance(a) - distance(b) ||
            a.start - b.start,
        );
      const result = planStart(width, request.start, length, flex);
      assert.deepEqual(
        result,
        {
          start: best.start,
          shift: best.start - request.start,
          recovered: best.available - request.available,
        },
        JSON.stringify({ width, length, requested: request.start }),
      );
      before += request.available;
      after += best.available;
      cases++;
      if (result.shift) moves++;
      distances[Math.abs(result.shift)]++;
    }
  }
  rows.push({
    length,
    cases,
    moves,
    before,
    after,
    recovered: after - before,
    distances,
  });
}
const sum = (field) => rows.reduce((total, row) => total + row[field], 0);
const report = {
  unit: 'minutes',
  minWindow: 10,
  maxWindow: 120,
  flex,
  population:
    'All valid whole-minute starts in synthetic windows for the four stay lengths. Each case counted once.',
  rows,
  totals: Object.fromEntries(
    ['cases', 'moves', 'before', 'after', 'recovered'].map((field) => [
      field,
      sum(field),
    ]),
  ),
};
const json = JSON.stringify(report, null, 2) + '\n';
if (process.argv.includes('--print')) process.stdout.write(json);
else {
  assert.equal(
    readFileSync(
      new URL('../docs/evidence/start-results.json', import.meta.url),
      'utf8',
    ),
    json,
    'Recheck and refresh start-results.json',
  );
  console.log(
    'Flexible starts match independent occupancy scans',
    report.totals,
  );
}
