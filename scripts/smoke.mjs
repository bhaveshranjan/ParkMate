// Public, read-only post-deployment checks. No accounts, keys or writes.
import assert from 'node:assert/strict';
const api = process.env.API_ORIGIN || 'https://parkmate-api-br.vercel.app';
const web = process.env.WEB_ORIGIN || 'https://parkmate-web-br.vercel.app';
async function get(url) {
  const result = await fetch(url, {
    signal: AbortSignal.timeout(20000),
    headers: { Origin: web },
  });
  assert.equal(result.status, 200, new URL(url).pathname);
  if (url.startsWith(api))
    assert.equal(result.headers.get('access-control-allow-origin'), web);
  return result;
}
const html = await (await get(web)).text();
assert.ok(html.includes('Reserve demo spot'), 'Missing interactive demo');
assert.ok(html.includes('href="/planner"'), 'Missing planner link');
const demo = await (await get(web + '/demo')).text();
assert.ok(
  html.includes('href="/demo"') &&
    demo.includes('Fern Court') &&
    demo.includes('Canopy Works') &&
    demo.includes('fictional spaces'),
);
console.log('Isolated demo catalogue passed.');
const planner = await (await get(web + '/planner')).text();
assert.ok(
  planner.includes('Suggested arrival') &&
    planner.includes('09:05') &&
    planner.includes('09:00'),
  'Missing flexible start example',
);
console.log('Planner and its example passed.');
assert.ok(
  html.includes('What could you earn?') &&
    html.includes('When do you need parking?'),
);
assert.ok(planner.includes('Custom flexibility'));
const json = async (route) => (await get(api + '/api' + route)).json();
const health = await json('/health');
assert.equal(health.status, 'ok');
assert.equal(health.database, 'up');
const ids = (results) => results.map((r) => r.id).sort();
const [list, a, b] = await Promise.all(
  ['/spaces', '/spaces?city=Bengaluru', '/spaces?city=Bangalore'].map(json),
);
assert.deepEqual(ids(a), ids(b), 'City alias results differ');
console.log(
  'Demo, API, CORS and database passed. Published listings:',
  list.length,
  'Bengaluru:',
  a.length,
);
if (list.length) {
  for (const item of [...list, await json('/spaces/' + list[0].id)]) {
    for (const field of [
      'addressLine1',
      'description',
      'latitude',
      'longitude',
      'ownerId',
    ])
      assert.ok(!(field in item), 'Public card leaked a protected field');
    assert.ok(Number.isFinite(item.area.lat) && Number.isFinite(item.area.lng));
  }
  assert.ok(Array.isArray(await json('/spaces/' + list[0].id + '/reviews')));
  console.log('Public list and detail privacy and review feed passed.');
  const from = Date.now();
  const params = new URLSearchParams({
    from: new Date(from).toISOString(),
    to: new Date(from + 28 * 86400000).toISOString(),
  });
  const result = await json(
    '/spaces/' + list[0].id + '/availability?' + params,
  );
  assert.ok(Array.isArray(result.intervals));
  let end = 0;
  for (const interval of result.intervals) {
    assert.ok(
      Date.parse(interval.start) >= end &&
        Date.parse(interval.end) > Date.parse(interval.start),
    );
    end = Date.parse(interval.end);
  }
  console.log(
    'Ordered, non-overlapping intervals on the first listing:',
    result.intervals.length,
  );
}
