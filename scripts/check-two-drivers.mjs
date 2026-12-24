import { checkVisits } from './visit-scenarios.mjs';
// End-to-end contract between the actual web picker and the compiled Nest API.
// Run only inside scripts/verify.sh with its dedicated disposable PostGIS instance.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import {
  bookingDays,
  indiaTime,
  shiftDate,
  slotSuggestion,
  toIso,
} from '../frontend/src/lib/booking.ts';

const db = new URL(process.env.DATABASE_URL || 'postgresql://invalid');
assert.equal(process.env.NODE_ENV, 'test');
assert.equal(db.hostname, '127.0.0.1');
assert.equal(db.pathname, '/parkmate_test');
assert.equal(db.port, process.env.PARKMATE_DISPOSABLE_PORT);
assert.equal(db.search, '');
assert.equal(process.env.PAYMENT_PROVIDER, 'stripe');
assert.ok(!process.env.STRIPE_SECRET_KEY);
const resolve = createRequire(
  new URL('../backend/package.json', import.meta.url),
).resolve;
const { NestFactory } = await import(resolve('@nestjs/core'));
const { ValidationPipe } = await import(resolve('@nestjs/common'));
const { AppModule } = await import('../backend/dist/app.module.js');
const app = await NestFactory.create(AppModule, {
  logger: false,
  abortOnError: false,
});
app.setGlobalPrefix('api');
app.useGlobalPipes(
  new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  }),
);
try {
  await app.listen(0, '127.0.0.1');
  const base = (await app.getUrl()) + '/api';
  async function call(
    path,
    method = 'GET',
    body,
    token,
    status = method === 'POST' ? 201 : 200,
  ) {
    const response = await fetch(base + path, {
      method,
      body: JSON.stringify(body),
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...(path === '/reservations/holds'
          ? { 'Idempotency-Key': randomUUID() }
          : {}),
      },
      signal: AbortSignal.timeout(10000),
    });
    assert.equal(
      response.status,
      status,
      method + ' ' + path + ' returned ' + response.status,
    );
    return response.json();
  }
  async function register(role) {
    const account = await call('/auth/register', 'POST', {
      role,
      displayName: 'Test ' + role,
      email: randomUUID() + '@example.com',
      password: randomUUID(),
    });
    return account.accessToken;
  }
  const host = await register('HOST');
  const first = await register('DRIVER');
  const next = await register('DRIVER');
  const { id } = await call(
    '/spaces',
    'POST',
    {
      name: 'Flexible start fixture',
      spaceType: 'OFFICE',
      addressLine1: '1 Sample Street',
      city: 'Bengaluru',
      postalCode: '560001',
      countryCode: 'IN',
      timezone: 'Asia/Kolkata',
      latitude: 12.97,
      longitude: 77.59,
      hourlyRateMinor: 6000,
    },
    host,
  );
  const day = shiftDate(indiaTime(Date.now()).slice(0, 10), 3);
  const at = (time) => toIso(day, time);
  const weekday = new Date(at('09:00')).getUTCDay() || 7;
  const endpoint = '/spaces/' + id + '/availability';
  await call(
    endpoint,
    'PUT',
    { windows: [{ weekday, startLocal: '09:00', endLocal: '09:30' }] },
    host,
  );
  await call('/spaces/' + id + '/publish', 'POST', {}, host);
  assert.ok((await call('/spaces?city=BLR')).some((place) => place.id === id));
  const slots = async () => {
    const { intervals } = await call(
      endpoint +
        '?' +
        new URLSearchParams({
          from: at('00:00'),
          to: toIso(shiftDate(day, 1), '00:00'),
        }),
    );
    return bookingDays(day, intervals, Date.now())[0].slots;
  };
  const reserve = async (driver, startAt, endAt) => {
    const stay = await call(
      '/reservations/holds',
      'POST',
      { spaceId: id, startAt, endAt },
      driver,
    );
    assert.equal(stay.status, 'CONFIRMED');
    assert.equal(stay.priceMinor, 0);
    return stay.id;
  };
  const cancel = async (driver, booking) =>
    call('/reservations/' + booking + '/cancel', 'POST', {}, driver);
  const original = await slots();
  assert.deepEqual(original, [{ start: at('09:00'), end: at('09:30') }]);
  const baseline = await reserve(first, at('09:05'), at('09:25'));
  assert.deepEqual(await slots(), []);
  await cancel(first, baseline);
  assert.deepEqual(await slots(), original);
  const suggestion = slotSuggestion(original[0], at('09:05'), 20);
  assert.equal(suggestion.time, '09:00');
  const moved = await reserve(first, at(suggestion.time), at('09:20'));
  const remaining = await slots();
  assert.deepEqual(remaining, [{ start: at('09:20'), end: at('09:30') }]);
  const other = await reserve(next, remaining[0].start, remaining[0].end);
  assert.deepEqual(await slots(), []);
  await cancel(first, moved);
  assert.deepEqual(await slots(), [{ start: at('09:00'), end: at('09:20') }]);
  await cancel(next, other);
  assert.deepEqual(await slots(), original);
  console.log(
    'Two drivers passed. 09:05 baseline left no bookable gap. 09:00 allowed a second confirmed stay. Both cancellations restored all 30 minutes.',
  );
  await checkVisits({
    guard: await register('HOST'),
    call,
    id,
    host,
    first,
    next,
    at,
    weekday,
    day,
    endpoint,
    slots,
    reserve,
    resolve,
  });
} finally {
  await app.close();
}
