// Run after npm run build against a migrated local database. Never contacts Stripe.
import assert from 'node:assert/strict';


import pg from 'pg';
import { PayoutsService } from '../dist/modules/payouts/payouts.service.js';
import { PaymentsService } from '../dist/modules/payments/payments.service.js';

const connectionString = process.env.DATABASE_URL;
assert.ok(connectionString && new URL(connectionString).pathname.endsWith('_test'), 'Use a disposable local test database');
assert.ok(
  ['localhost', '127.0.0.1'].includes(new URL(connectionString).hostname),
);
const db = new pg.Client({ connectionString });
await db.connect();
try {
  await db.query('BEGIN');
  for (const name of [
    'users',
    'parking_spaces',
    'payments',
    'reservations',
    'payout_transfers',
    'payment_events',
  ]) {
    await db.query(
      `CREATE TEMP TABLE ${name} (LIKE public.${name} INCLUDING ALL) ON COMMIT DROP`,
    );
  }
  await db.query(
    "ALTER TABLE reservations ADD COLUMN IF NOT EXISTS booking_provider text DEFAULT 'stripe', ADD COLUMN IF NOT EXISTS booking_fee_minor integer",
  );
  await db.query(
    'ALTER TABLE payout_transfers ADD COLUMN IF NOT EXISTS cashfree_vendor_id text',
  );
  process.env.STRIPE_SECRET_KEY = 'sk_test_simulation';
  const ids = (
    await db.query(`INSERT INTO users(email,display_name,role)
    VALUES ('host@example.com','Host','HOST'), ('driver@example.com','Driver','DRIVER')
    RETURNING id`)
  ).rows;
  const host = { sub: ids[0].id, role: 'HOST' };
  const driver = ids[1].id;
  const space = (
    await db.query(
      `INSERT INTO parking_spaces(owner_id,name,space_type,address_line1,city,postal_code,country_code,timezone,location,hourly_rate_minor,currency_code)
    VALUES ($1,'Office','OFFICE','Test','Mumbai','400001','IN','Asia/Kolkata',ST_Point(72.8,19.1,4326)::geography,6000,'INR') RETURNING id`,
      [host.sub],
    )
  ).rows[0].id;
  async function booking(hours, free = false, status = 'CONFIRMED') {
    const end = new Date(Date.now() + hours * 3600000);
    const start = new Date(+end - 3600000);
    return (
      await db.query(
        `INSERT INTO reservations(parking_space_id,driver_id,start_at,end_at,reserved_range,status,price_minor,list_price_minor,is_free_booking)
      VALUES ($1,$2,$3,$4,tstzrange($3,$4,'[)'),$5,$6,6000,$7) RETURNING id`,
        [space, driver, start, end, status, free ? 0 : 6000, free],
      )
    ).rows[0].id;
  }
  const paid = await booking(-2);
  const promo = await booking(-4, true);
  const unpaid = await booking(-6);
  const cancelled = await booking(-8, false, 'CANCELLED');
  const future = await booking(2, true);
  await db.query(
    `INSERT INTO payments(reservation_id,payer_id,provider,amount_minor,currency_code,status)
    VALUES ($1,$2,'stripe',6000,'INR','SUCCEEDED')`,
    [paid, driver],
  );
  const gateway = { constructWebhookEvent: (data) => data };
  const payments = new PaymentsService(
    { transaction: (fn) => fn(db) },
    gateway,
  );
  let calls = 0,
    ready = false,
    lowBalance = false;
  const notify = (id, reversed = false) =>
    payments.handleStripeWebhook({
      id: crypto.randomUUID(),
      type: reversed ? 'transfer.reversed' : 'transfer.created',
      data: {
        object: {
          id: 'tr_' + id,
          destination: 'acct_test',
          currency: 'inr',
          amount: 5400,
          metadata: { reservationId: id },
          reversed,
        },
      },
    });
  process.env.PLATFORM_FEE_BPS = '1000';
  const payouts = new PayoutsService(
    db,
    {
      async createTransfer(input) {
        calls++;
        assert.equal(input.destinationAccountId, 'acct_test');
        assert.equal(input.amountMinor, 5400);
        assert.equal(
          input.idempotencyKey,
          'parkmate-transfer-' + input.reservationId,
        );
        if (lowBalance)
          throw Object.assign(new Error(), { code: 'balance_insufficient' });
        await notify(input.reservationId);
        return { id: 'tr_' + input.reservationId };
      },
    },
    {
      getStatus: async () => ({
        readyForTransfers: ready,
        accountId: 'acct_test',
      }),
    },
  );
  await assert.rejects(
    payouts.completeReservation(future, host),
    /not eligible/,
  );
  await assert.rejects(
    payouts.completeReservation(paid, { ...host, sub: driver }),
    /not eligible/,
  );
  await assert.rejects(
    payouts.completeReservation(paid, host),
    /Set up Stripe/,
  );
  await db.query(
    "UPDATE users SET stripe_connect_account_id='acct_test' WHERE id=$1",
    [host.sub],
  );
  await assert.rejects(payouts.retryTransfer(paid, host), /verification/);
  ready = true;
  assert.equal((await payouts.retryTransfer(paid, host)).status, 'PAID');
  await payouts.retryTransfer(paid, host);
  assert.equal(calls, 1);
  lowBalance = true;
  await assert.rejects(
    payouts.completeReservation(promo, host),
    /insufficient/,
  );
  lowBalance = false;
  assert.equal((await payouts.releaseDueTransfers()).released, 1);
  assert.equal((await payouts.releaseDueTransfers()).released, 0);
  await assert.rejects(
    payouts.retryTransfer(unpaid, host),
    /successfully paid/,
  );
  await assert.rejects(payouts.retryTransfer(cancelled, host), /not found/);
  const summary = (await payouts.listHostEarnings(host)).summary;
  assert.equal(summary.paidMinor, 10800);
  assert.equal(summary.platformFeeMinor, 1200);
  await notify(paid, true);
  await notify(paid);
  assert.equal((await payouts.retryTransfer(paid, host)).status, 'FAILED');
  assert.equal(calls, 3);
  assert.equal((await payouts.listHostEarnings(host)).summary.paidMinor, 5400);
  console.log(
    'Host transfer checks passed with simulated Stripe and local PostgreSQL',
  );
} finally {
  await db.query('ROLLBACK');
  await db.end();
}
