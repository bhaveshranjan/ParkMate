import { readFileSync } from 'node:fs';
// Called only by the guarded disposable-database journey.
import assert from 'node:assert/strict';
export async function checkVisits({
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
}) {
  const path = '/spaces/' + id;
  for (const card of [
    await call(path),
    (await call('/spaces?city=BLR')).find((x) => x.id === id),
  ]) {
    for (const key of [
      'addressLine1',
      'ownerId',
      'latitude',
      'longitude',
      'description',
    ])
      assert.ok(!(key in card));
  }
  const calendar = () => call(path + '/calendar', 'GET', undefined, host);
  const windows = [
    { weekday, startLocal: '09:00', endLocal: '09:30' },
    { weekday, startLocal: '12:00', endLocal: '13:30' },
  ];
  const edit = (data, status = 200) =>
    call(endpoint, 'PUT', { windows, ...data }, host, status);
  // Local image fixture exercises payload size, validator, storage and removal.
  const photo =
    'data:image/jpeg;base64,' +
    readFileSync(
      new URL('../docs/evidence/ParkMate-mobile.jpg', import.meta.url),
    ).toString('base64');
  await edit({ photo: 'data:text/plain;base64,SGVsbG8=' }, 400);
  await edit({
    photo,
    closed: [day],
    bufferMinutes: 5,
    vehicleFit: 'SUV',
    publicArea: 'Test area',
  });
  assert.deepEqual(await slots(), []);
  assert.equal((await call(path)).photo, photo);
  await edit({ photo: '' });
  assert.equal((await call(path)).photo, null);
  const version = (await calendar()).version;
  await edit({ closed: [], paused: true, version });
  await call(path, 'GET', undefined, undefined, 404);
  await edit({ version }, 409);
  await edit({ paused: false });
  assert.equal((await slots()).length, 2);
  assert.equal((await call(path)).vehicleFit, 'SUV');
  const request = { spaceId: id, startAt: at('09:00'), endAt: at('09:20') };
  const q = await call('/reservations/quote', 'POST', request, first);
  assert.deepEqual(
    [q.priceMinor, q.list, q.discount, q.refundPercent],
    [0, 2000, 2000, 100],
  );
  await call(
    '/reservations/holds',
    'POST',
    { ...request, expectedMinor: 2000 },
    first,
    409,
  );
  const stay = await reserve(first, request.startAt, request.endAt);
  await call(
    '/reservations/holds',
    'POST',
    { spaceId: id, startAt: at('09:20'), endAt: at('09:30') },
    next,
    409,
  );
  const visit = '/visits/' + stay;
  const view = (token) => call(visit, 'GET', undefined, token);
  const act = (token, action, data = {}, status = 201) =>
    call(visit, 'POST', { action, ...data }, token, status);
  await call(visit, 'GET', undefined, next, 404);
  assert.equal((await view(first)).arrival.address, '1 Sample Street');
  await act(first, 'rate', { stars: 5, text: 'early' }, 409);
  await act(first, 'entry-code', { plate: 'TEST1234' }, 409);
  await act(first, 'open', { category: 'Access', text: 'Test gate issue' });
  const ticket = (await view(host)).tickets[0].id;
  await act(host, 'reply', { ticket, text: 'Test response' });
  await act(first, 'escalate', { ticket });
  assert.equal((await view(first)).tickets[0].messages.length, 2);
  await act(host, 'close', { ticket }, 404);
  await act(first, 'close', { ticket });
  // Shift only the isolated, newly created fixture to the current check-in window.
  const { Client } = (await import(resolve('pg'))).default;
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    await db.query(
      "update reservations set start_at=now()-interval '1 min', end_at=now()+interval '19 min',reserved_range=tstzrange(now()-interval '1 min',now()+interval '19 min','[)') where id=$1",
      [stay],
    );
    const { code } = await act(first, 'entry-code', { plate: 'TEST1234' });
    assert.equal((await view(host)).plate, 'TEST1234');
    await act(
      host,
      'enter',
      { code: '000000', plate: 'TEST1234', checked: true },
      409,
    );
    await act(host, 'enter', { code, plate: 'TEST1234', checked: true });
    await act(host, 'enter', { code, plate: 'TEST1234', checked: true }, 409);
    await db.query(
      "update reservations set start_at=now()-interval '21 min',end_at=now()-interval '1 min',reserved_range=tstzrange(now()-interval '21 min',now()-interval '1 min','[)') where id=$1",
      [stay],
    );
    assert.equal((await view(host)).overdue, true);
    const exit = await act(first, 'exit-code');
    await act(host, 'leave', {
      code: exit.code,
      plate: 'TEST1234',
      checked: true,
    });
    assert.equal((await view(first)).arrival, null);
    await act(first, 'rate', { stars: 4, text: 'Test review' });
    await act(first, 'rate', { stars: 5, text: 'Duplicate' }, 409);
    assert.equal((await call(path + '/reviews'))[0].stars, 4);
    assert.equal((await call(path)).rating, 4);
  } finally {
    await db.end();
  }
  console.log(
    'Passed privacy, calendar, buffer, quote, gate, overstay, verified review and support checks.',
  );
}
