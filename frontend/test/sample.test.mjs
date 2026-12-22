import test from 'node:test';
import assert from 'node:assert/strict';
import { openings, samples, timeAt } from '../src/lib/sample.ts';
import { optionsFor, toIso } from '../src/lib/booking.ts';

test('all demo start times agree with the real booking picker for every duration', () => {
  samples.forEach((place, index) => {
    const iso = (i) => toIso('2026-12-22', timeAt(i));
    const windows = place.open.map(([from, to]) => ({
      start: iso(from),
      end: iso(to),
    }));
    for (const n of [10, 20, 30, 60])
      for (let i = 0; i < 18; i++)
        assert.equal(
          openings(index, n).includes(i),
          optionsFor(windows, iso(i)).options.includes(n),
        );
  });
});
test('exact fits work and a longer stay skips the occupied interval', () => {
  assert.equal(openings(0, 20)[0], 3);
  assert.deepEqual(openings(0, 60), [10]);
  assert.deepEqual(openings(1, 60), []);
  assert.equal(timeAt(18), '12:00');
});
