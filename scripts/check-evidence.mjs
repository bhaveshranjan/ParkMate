import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
const read = (path) => readFileSync(resolve(root, path), 'utf8').trim();
const evidence = read('docs/evidence/README.md');
for (let i = 1; i <= 8; i++)
  assert.ok(evidence.includes('| ' + i + ' · '), 'Missing stage ' + i);
let links = 0;
for (const document of [
  'README.md',
  'AGENTS.md',
  'docs/architecture.md',
  'docs/evidence/README.md',
  'docs/evidence/flexible-start-plan.md',
  'docs/evidence/validation.md',
  'docs/evidence/owner-driver.md',
]) {
  for (const [, url] of read(document).matchAll(/\]\(([^)]+)\)/g)) {
    if (/^(https?:|#)/.test(url)) continue;
    const target = resolve(root, dirname(document), url.split('#')[0]);
    assert.ok(
      !relative(root, target).startsWith('..') && existsSync(target),
      document + ' missing ' + url,
    );
    links++;
  }
}
console.log(
  'Evidence checks passed for eight stages and',
  links,
  'local references.',
);

const snapshot = JSON.parse(read('docs/evidence/start-results.json'));
const study = read('docs/evidence/validation.md');
const numbers = (n) => n.toLocaleString('en-US');
for (const row of snapshot.rows) {
  const cells = [
    row.length + ' min',
    numbers(row.cases),
    numbers(row.moves),
    numbers(row.recovered),
  ];
  assert.ok(
    study.includes('| ' + cells.join(' | ') + ' |'),
    'Benchmark table differs for ' + row.length + ' minutes',
  );
}
const { cases, moves, before, recovered } = snapshot.totals;
const improved = ((100 * moves) / cases).toFixed(1) + '%';
const capacity = ((100 * recovered) / before).toFixed(2) + '%';
assert.ok(
  study.includes(improved) &&
    read('README.md').includes(improved) &&
    study.includes(capacity),
  'Recheck the published benchmark percentages',
);
console.log('Benchmark table and published percentages match.');
