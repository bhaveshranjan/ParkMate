import { createHmac } from 'node:crypto';
import { CashfreeGateway } from '../dist/modules/payments/cashfree.gateway.js';
import { ReservationsService } from '../dist/modules/reservations/reservations.service.js';
// Run after npm run build against a migrated local database. Never contacts Stripe.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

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
    'payment_refunds',
  ]) {
    await db.query(
      `CREATE TEMP TABLE ${name} (LIKE public.${name} INCLUDING ALL) ON COMMIT DROP`,
    );
  }
  if (
    !(
      await db.query(
        "select 1 from pg_attribute where attrelid='pg_temp.reservations'::regclass and attname='booking_provider'",
      )
    ).rowCount
  )
    await db.query(
      readFileSync('database/migrations/009_booking_provider.sql', 'utf8'),
    );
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

  process.env.PAYMENT_PROVIDER = 'cashfree_sandbox';
  process.env.CASHFREE_SANDBOX_VENDORS = JSON.stringify({
    [host.sub]: 'sandbox_host',
  });
  process.env.CASHFREE_APP_ID = 'simulation';
  process.env.CASHFREE_SECRET_KEY = 'simulation';
  process.env.PLATFORM_FEE_BPS = '500';
  await db.query("UPDATE parking_spaces SET status='PUBLISHED'");
  const gateway = new CashfreeGateway();
  const database = { query: db.query.bind(db), transaction: (fn) => fn(db) };
  const payments = new PaymentsService(database, {}, gateway);
  const bookings = new ReservationsService(
    database,
    { isIntervalAvailable: async () => true },
    payments,
  );
  const payouts = new PayoutsService(database, {}, {}, gateway);
  const actor = { sub: driver, role: 'DRIVER' };
  let transfers = 0;
  const orders = new Map();
  globalThis.fetch = async (url, options) => {
    assert.ok(url.startsWith('https://sandbox.cashfree.com/pg/'));
    const body = options.body ? JSON.parse(options.body) : {};
    if (url.endsWith('/orders')) {
      assert.equal(body.order_amount, 10);
      orders.set(body.order_id, body);
      return Response.json({
        ...body,
        order_status: 'ACTIVE',
        payment_session_id: 'demo',
      });
    }
    if (url.endsWith('/refunds')) {
      assert.equal(body.refund_amount, 10);
      return Response.json({
        ...body,
        order_id: url.split('/').at(-2),
        refund_status: 'PENDING',
      });
    }
    if (url.endsWith('/sandbox_host/transfer')) {
      assert.equal(body.transfer_from, 'MERCHANT');
      assert.equal(body.transfer_amount, 57);
      transfers++;
      return Response.json({
        settlement_id: 123,
        transfer_details: { ...body, vendor_id: 'sandbox_host' },
      });
    }
    throw Error('Unexpected sandbox request');
  };
  const hook = async (event) => {
    const body = Buffer.from(JSON.stringify(event));
    const ts = String(Date.now());
    const sig = createHmac('sha256', 'simulation')
      .update(ts)
      .update(body)
      .digest('base64');
    await assert.rejects(
      payments.handleCashfreeWebhook(body, ts, 'bad'),
      /signature/,
    );
    return payments.handleCashfreeWebhook(body, ts, sig);
  };
  for (let i = 0; i < 11; i++) {
    const start = Date.now() + (6 + i * 2) * 3600000;
    const b = await bookings.createHold(actor, {
      spaceId: space,
      startAt: new Date(start).toISOString(),
      endAt: new Date(start + 3600000).toISOString(),
    });
    assert.equal(b.priceMinor, i < 10 ? 1000 : 6000);
    assert.equal(b.platformFeeMinor, 300);
    if (i > 1) continue;
    await payments.createPaymentIntent(b.id, actor);
    const order = [...orders.values()].at(-1);
    const event = {
      type: 'PAYMENT_SUCCESS_WEBHOOK',
      data: {
        order,
        payment: {
          payment_status: 'SUCCESS',
          payment_currency: 'INR',
          payment_amount: 10,
          cf_payment_id: String(i + 1),
        },
      },
    };
    await hook(event);
    assert.ok((await hook(event)).duplicate);
    if (i === 0) {
      const cancelled = await bookings.cancel(b.id, actor);
      assert.equal(cancelled.cancellationRefundAmountMinor, 1000);
      await hook({
        type: 'REFUND_STATUS_WEBHOOK',
        data: {
          refund: {
            order_id: order.order_id,
            refund_id: 'rf_' + b.id.replaceAll('-', ''),
            refund_status: 'SUCCESS',
            refund_amount: 10,
          },
        },
      });
      assert.equal(
        (await bookings.listMine(actor))[0].paymentStatus,
        'REFUNDED',
      );
    } else {
      await db.query(
        "UPDATE reservations SET start_at=now()-interval '2 hours',end_at=now()-interval '1 hour',reserved_range=tstzrange(now()-interval '2 hours',now()-interval '1 hour') WHERE id=$1",
        [b.id],
      );
      await payouts.completeReservation(b.id, host);
      await payouts.retryTransfer(b.id, host);
      assert.equal(transfers, 1);
      assert.equal(
        (await payouts.listHostEarnings(host)).summary.paidMinor,
        5700,
      );
    }
  }
  console.log('Cashfree simulation passed');
} finally {
  await db.query('ROLLBACK');
  await db.end();
}
