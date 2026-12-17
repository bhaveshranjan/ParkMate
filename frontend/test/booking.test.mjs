import test from 'node:test';
import assert from 'node:assert/strict';
import {
  bookingDays,
  optionsFor,
  shiftDate,
  toIso,
} from '../src/lib/booking.ts';

const today = '2026-12-17';
const monday = '2026-12-21';
const now = Date.parse(toIso(today, '12:00'));
const windowFor = (date, start, end) => ({
  start: toIso(date, start),
  end: toIso(date, end),
});

test('skips unavailable dates and selects the first future IST interval', () => {
  const days = bookingDays(today, [windowFor(monday, '09:00', '17:00')], now);
  const first = days.find((d) => d.slots.length);
  assert.equal(first.date, monday);
  assert.equal(first.slots[0].start, '2026-12-21T03:30:00.000Z');
  assert.ok(optionsFor(first.slots, first.slots[0].start).options.includes(60));
  assert.equal(days.filter((d) => !d.slots.length).length, 27);
});

test('orders gaps and excludes unavailable durations and gaps under ten minutes', () => {
  const slots = bookingDays(
    today,
    [
      windowFor(today, '16:40', '17:00'),
      windowFor(today, '12:20', '12:30'),
      windowFor(today, '12:10', '12:19'),
      windowFor(today, '09:00', '10:00'),
    ],
    now,
  )[0].slots;
  assert.equal(slots.length, 2);
  assert.deepEqual(optionsFor(slots, slots[0].start).options, [10]);
  assert.deepEqual(optionsFor(slots, slots[1].start).options, [10, 20]);
  assert.deepEqual(optionsFor(slots, toIso(today, '16:50')).options, [10]);
  assert.deepEqual(optionsFor(slots, toIso(today, '16:51')).options, []);
  assert.deepEqual(optionsFor(slots, toIso(today, '13:00')).options, []);
});

test('excludes elapsed starts even at exact minute boundaries', () => {
  const intervals = [windowFor(today, '11:00', '12:11')];
  assert.equal(
    bookingDays(today, intervals, now)[0].slots[0].start,
    toIso(today, '12:01'),
  );
  assert.equal(bookingDays(today, intervals, now + 60000)[0].slots.length, 0);
});

test('handles empty pages and IST year rollover', () => {
  assert.equal(
    bookingDays(today, [], now).some((d) => d.slots.length),
    false,
  );
  assert.equal(shiftDate('2026-12-31', 1), '2027-01-01');
  assert.equal(shiftDate(shiftDate(today, 28), -28), today);
});
