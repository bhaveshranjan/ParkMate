import assert from 'node:assert/strict';
import test from 'node:test';
import {
  replacesHours,
  allowedShift,
  misplacedPin,
  planStart,
  slotSuggestion,
  toIso,
} from '../src/lib/booking.ts';

test('five minutes earlier joins two unusable fragments', () => {
  assert.deepEqual(planStart(30, 5, 20, 5), {
    start: 0,
    shift: -5,
    recovered: 10,
  });
});
test('later is closer and wins, and zero gain never moves a driver', () => {
  assert.deepEqual(planStart(30, 6, 20, 5), {
    start: 10,
    shift: 4,
    recovered: 10,
  });
  for (const input of [
    [30, 5, 20, 4],
    [20, 0, 20, 5],
    [29, 4, 20, 5],
    [60, 20, 20, 5],
    [30, 5, 20, 0],
  ])
    assert.deepEqual(planStart(...input), {
      start: input[1],
      shift: 0,
      recovered: 0,
    });
});
test('refuses invalid, oversize, fractional and non-finite inputs', () => {
  for (const input of [
    [19, 0, 20, 5],
    [30, -1, 20, 5],
    [30, 0, 9, 5],
    [30, 0, 20, -1],
    [30, 0.5, 20, 5],
    [30, 0, 20, Infinity],
    [10000, 1, 20, 5],
  ])
    assert.equal(planStart(...input), null);
});
test('rounds inward and never crosses the selected interval or the IST boundary', () => {
  const stamp = (t) => toIso('2026-12-30', t);
  const slot = { start: stamp('23:30'), end: toIso('2026-12-31', '00:00') };
  assert.equal(slotSuggestion(slot, stamp('23:35'), 20)?.time, '23:30');
  const clipped = {
    ...slot,
    start: new Date(Date.parse(slot.start) + 1).toISOString(),
  };
  assert.equal(slotSuggestion(clipped, stamp('23:35'), 20), null);
  assert.equal(slotSuggestion(slot, stamp('23:45'), 20), null);
  assert.equal(slotSuggestion(undefined, '', 20), null);
});

test('a fixed 09:05 arrival must not move to fit an incompatible stay', () => {
  assert.equal(planStart(30, 5, 30, 0), null);
  assert.deepEqual(planStart(30, 5, 20, 5, 5), {
    start: 5,
    shift: 0,
    recovered: 0,
  });
  assert.deepEqual(planStart(35, 5, 20, 5, 5), {
    start: 0,
    shift: -5,
    recovered: 10,
  });
});

test('search and booking honour the requested direction and tolerance', () => {
  const stamp = (t) => toIso('2026-12-30', t);
  const slot = { start: stamp('09:00'), end: stamp('09:30') };
  assert.equal(
    slotSuggestion(slot, stamp('09:06'), 20, 0, 5, false)?.time,
    '09:10',
  );
  assert.equal(slotSuggestion(slot, stamp('09:06'), 20, 0, 5, true), null);
  assert.equal(slotSuggestion(slot, stamp('09:05'), 20, 0, 2), null);
  assert.equal(slotSuggestion(slot, stamp('09:05'), 20, 0, 0), null);
  assert.equal(allowedShift(-1, 0, false), false);
  assert.equal(allowedShift(-2, 2, true), true);
  assert.equal(allowedShift(1, 2, true), false);
});

test('hide pins far outside Bengaluru without altering other cities', () => {
  assert.equal(misplacedPin('BLR', { lat: 57, lng: 75 }), true);
  assert.equal(misplacedPin('Bengaluru', { lat: 12.98, lng: 77.6 }), false);
  assert.equal(misplacedPin('Mumbai', { lat: 19, lng: 72.85 }), false);
});

test('weekday preset warns before replacing Sunday, Saturday or multiple shifts', () => {
  for (const weekday of [7, 6])
    assert.equal(replacesHours([{ weekday }]), true);
  assert.equal(replacesHours([{ weekday: 2 }, { weekday: 3 }]), true);
  assert.equal(replacesHours([{ weekday: 5 }]), false);
  assert.equal(replacesHours([]), false);
});
