import test from 'node:test';
import assert from 'node:assert/strict';
import { catalogue, cost, fits, nextOpening } from '../src/lib/demo.ts';
import {
  toIso,
  nextFit,
  backupCriteria,
  tightHandovers,
} from '../src/lib/booking.ts';
test('catalogue covers three markets with 12 distinct examples and usable alternatives', () => {
  assert.equal(new Set(catalogue.map((b) => b.name)).size, 12);
  for (const city of ['Bengaluru', 'Mumbai', 'Delhi'])
    assert.ok(
      catalogue.filter(
        (b) => b.city === city && b.fit === 3 && fits(b, 0, 540, 60),
      ).length >= 2,
    );
  assert.equal(cost(catalogue[0], 20), 2000);
});
test('handover and one-off meeting boundaries are half-open', () => {
  const b = catalogue[0],
    c = { paused: false, gap: 5, day: 0, start: 660, end: 720 };
  assert.equal(fits(b, 0, 600, 60, c), true);
  assert.equal(fits(b, 0, 601, 60, c), false);
  assert.equal(fits(b, 0, 720, 25, c), true);
  assert.equal(fits(b, 0, 720, 26, c), false);
  assert.equal(nextOpening(b, 0, 750, 60, c).time, 815);
  assert.equal(nextOpening(b, 0, 540, 20, { ...c, paused: true }), null);
  assert.deepEqual(nextOpening(catalogue[1], 6, 540, 60), {
    day: 0,
    time: 480,
  });
});
test('published search stays within tolerance and looks ahead one week', () => {
  const date = '2027-01-04',
    c = { date, time: '16:01', flex: 0, earlierOnly: false, length: 60 };
  const slot = (date, end) => ({
    start: toIso(date, '09:00'),
    end: toIso(date, end),
  });
  const slots = [slot(date, '17:00'), slot('2027-01-11', '17:01')];
  assert.equal(nextFit(slots, c, 0).date, '2027-01-11');
  assert.equal(
    nextFit(slots, { ...c, flex: 1, earlierOnly: true }, 0).time,
    '16:00',
  );
  assert.equal(nextFit([slot('2027-01-12', '18:00')], c, 0), null);
});

test('backup keeps the original Indian date, appointment and vehicle constraints', () => {
  const c = { size: 'SUV', flex: 2, earlierOnly: true };
  assert.deepEqual(
    backupCriteria(
      { start: '2026-12-25T18:55:00Z', end: '2026-12-25T19:55:00Z' },
      c,
    ),
    { ...c, date: '2026-12-26', time: '00:25', length: 60 },
  );
});
test('owner preview warns when a proposed handover exceeds the actual gap', () => {
  const at = (t) => toIso('2026-12-25', t);
  const stays = [
    { start: at('10:05'), end: at('11:00') },
    { start: at('09:00'), end: at('10:00') },
  ];
  assert.deepEqual(tightHandovers(stays, 5), []);
  assert.deepEqual(tightHandovers(stays, 10), [
    { start: at('10:05'), minutes: 5 },
  ]);
});
