// Explicit, one-time sandbox setup. Never run during builds or application startup.
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
const local = new URL('../.env', import.meta.url);
const env = { ...parseEnv(readFileSync(local, 'utf8')), ...process.env };
if (!env.CASHFREE_APP_ID || !env.CASHFREE_SECRET_KEY) {
  throw new Error('Set the two Cashfree Payment Gateway sandbox credentials in backend/.env first.');
}
const response = await fetch('https://sandbox.cashfree.com/pg/simulate/easy-split/enable', {
  method: 'POST',
  redirect: 'error',
  signal: AbortSignal.timeout(15000),
  headers: {
    'x-api-version': '2026-01-01',
    'x-client-id': env.CASHFREE_APP_ID,
    'x-client-secret': env.CASHFREE_SECRET_KEY,
  },
});
if (!response.ok) throw new Error('Sandbox enablement returned HTTP ' + response.status);
console.log('Cashfree accepted the Easy Split sandbox request. Verify the test vendors before mapping host IDs.');
