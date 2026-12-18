import {
  CashfreeGateway,
  cashfreeProvider,
  orderIdFor,
  refundIdFor,
} from './cashfree.gateway.js';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import Stripe from 'stripe';
import { DatabaseService } from '../../database/database.service.js';
import { AuthenticatedUser } from '../auth/auth.types.js';
import { StripeGateway } from './stripe.gateway.js';

export interface CreateRefundInput {
  paymentIntentId: string;
  amountMinor: number;
  reservationId: string;
  idempotencyKey: string;
}

interface ReservationPaymentRow {
  booking_provider: string;
  provider: string | null;
  reservation_id: string;
  driver_id: string;
  reservation_status: string;
  hold_expires_at: Date | null;
  amount_minor: number;
  currency_code: string;
  payment_id: string | null;
  provider_payment_id: string | null;
  payment_status: string | null;
}

interface PaymentRow {
  id: string;
  reservation_id: string;
  payer_id: string;
  provider: string;
  provider_payment_id: string | null;
  amount_minor: number;
  currency_code: string;
  status: string;
}

@Injectable()
export class PaymentsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly stripe: StripeGateway,
    private readonly cashfree: CashfreeGateway,
  ) {}

  async createPaymentIntent(
    reservationId: string,
    payer: AuthenticatedUser,
    idempotencyKey?: string,
  ) {
    const reservation = await this.getReservationPayment(
      reservationId,
      payer.sub,
    );

    if (!reservation) {
      throw new NotFoundException('Payment-ready reservation not found');
    }

    if (reservation.reservation_status !== 'HOLD') {
      throw new ConflictException('Only active reservation holds can be paid');
    }

    if (
      reservation.hold_expires_at &&
      reservation.hold_expires_at <= new Date()
    ) {
      throw new ConflictException('Reservation hold has expired');
    }

    if (reservation.amount_minor <= 0) {
      throw new BadRequestException(
        'Reservation amount must be greater than zero',
      );
    }

    if (
      reservation.provider &&
      reservation.provider !== reservation.booking_provider
    )
      throw new ConflictException('Booking provider mismatch');
    if (reservation.booking_provider === cashfreeProvider) {
      if (reservation.currency_code !== 'INR' || !reservation.hold_expires_at)
        throw new BadRequestException('Cashfree requires an INR hold.');
      const order = await this.cashfree.checkout(
        reservationId,
        payer.sub,
        reservation.amount_minor,
        reservation.hold_expires_at,
        !!reservation.payment_id,
      );
      await this.database.query(
        `INSERT INTO payments(reservation_id,payer_id,provider,provider_payment_id,amount_minor,currency_code)
          VALUES ($1,$2,$3,$4,$5,'INR') ON CONFLICT (reservation_id) DO NOTHING`,
        [
          reservationId,
          payer.sub,
          cashfreeProvider,
          order.order_id,
          reservation.amount_minor,
        ],
      );
      return {
        provider: cashfreeProvider,
        paymentSessionId: order.payment_session_id,
        status:
          order.order_status === 'PAID'
            ? 'succeeded'
            : 'requires_payment_method',
        amountMinor: reservation.amount_minor,
        currencyCode: 'INR',
        clientSecret: null,
      };
    }
    if (reservation.payment_id && reservation.provider_payment_id) {
      const existing = await this.stripe.retrievePaymentIntent(
        reservation.provider_payment_id,
      );
      return this.toClientPayment(existing, reservation);
    }

    const providerPayment = await this.stripe.createPaymentIntent(
      {
        amountMinor: reservation.amount_minor,
        currencyCode: reservation.currency_code,
        reservationId,
        payerId: payer.sub,
      },
      idempotencyKey?.trim() || `parkmate-reservation-${reservationId}`,
    );

    try {
      const result = await this.database.query<PaymentRow>(
        `INSERT INTO payments (
           reservation_id, payer_id, provider, provider_payment_id,
           amount_minor, currency_code, status
         )
         VALUES ($1, $2, 'stripe', $3, $4, $5, $6)
         ON CONFLICT (reservation_id) DO UPDATE
           SET provider_payment_id = COALESCE(payments.provider_payment_id, EXCLUDED.provider_payment_id),
               status = EXCLUDED.status,
               updated_at = now()
         RETURNING id, reservation_id, payer_id, provider, provider_payment_id,
                   amount_minor, currency_code, status`,
        [
          reservationId,
          payer.sub,
          providerPayment.id,
          reservation.amount_minor,
          reservation.currency_code,
          this.paymentStatus(providerPayment.status),
        ],
      );

      return this.toClientPayment(providerPayment, reservation, result.rows[0]);
    } catch (error) {
      if ((error as { code?: string }).code === '23505') {
        const existing = await this.getReservationPayment(
          reservationId,
          payer.sub,
        );
        if (existing?.provider_payment_id) {
          const providerIntent = await this.stripe.retrievePaymentIntent(
            existing.provider_payment_id,
          );
          return this.toClientPayment(providerIntent, existing);
        }
      }

      throw error;
    }
  }

  createRefund(input: CreateRefundInput & { provider: string }) {
    if (input.provider === cashfreeProvider)
      return this.cashfree.refund(
        input.reservationId,
        input.paymentIntentId,
        input.amountMinor,
      );
    return this.stripe.createRefund(input, input.idempotencyKey);
  }

  async handleCashfreeWebhook(
    body: Buffer,
    timestamp: string,
    signature: string,
  ) {
    this.cashfree.verify(body, timestamp, signature);
    const event = JSON.parse(body.toString()) as {
      type: string;
      data?: {
        order?: { order_id: string };
        payment?: {
          payment_status: string;
          payment_currency: string;
          payment_amount: number;
          cf_payment_id: string;
        };
        refund?: {
          order_id: string;
          refund_id: string;
          refund_status: string;
          refund_amount: number;
        };
      };
    };
    const refund = event.data?.refund;
    const payment = event.data?.payment;
    const orderId = refund?.order_id ?? event.data?.order?.order_id;
    if (!orderId || !/^pm_[a-f0-9]{32}$/.test(orderId))
      return { ignored: true };
    const paid =
      event.type === 'PAYMENT_SUCCESS_WEBHOOK' &&
      payment?.payment_status === 'SUCCESS';
    if (!paid && !refund) return { ignored: true };
    return this.database.transaction(async (client) => {
      const row = (
        await client.query<PaymentRow>(
          'SELECT * FROM payments WHERE provider=$1 AND provider_payment_id=$2 FOR UPDATE',
          [cashfreeProvider, orderId],
        )
      ).rows[0];
      if (!row || orderIdFor(row.reservation_id) !== orderId)
        throw new ConflictException('Unknown Cashfree order');
      const eventId = refund
        ? refund.refund_id + ':' + refund.refund_status
        : payment?.cf_payment_id;
      if (!eventId) throw new BadRequestException('Missing payment reference');
      const inserted = await client.query(
        `INSERT INTO payment_events(provider,provider_event_id,event_type,payload)
         VALUES($1,$2,$3,$4) ON CONFLICT(provider_event_id) DO NOTHING`,
        [
          cashfreeProvider,
          'cf:' + orderId + ':' + eventId,
          event.type,
          { orderId, eventId },
        ],
      );
      if (!inserted.rowCount) return { duplicate: true };
      if (refund) {
        if (refund.refund_id !== refundIdFor(row.reservation_id))
          throw new BadRequestException('Wrong refund');
        const state =
          refund.refund_status === 'SUCCESS'
            ? 'SUCCEEDED'
            : refund.refund_status === 'FAILED'
              ? 'FAILED'
              : 'PENDING';
        const amount = Math.round(refund.refund_amount * 100);
        const result = await client.query(
          `UPDATE payment_refunds SET status=$1, updated_at=now(),
            completed_at=CASE WHEN $1='SUCCEEDED' THEN now() ELSE NULL END
            WHERE payment_id=$2 AND amount_minor=$3 AND provider_refund_id=$4 AND status<>'SUCCEEDED'`,
          [state, row.id, amount, refund.refund_id],
        );
        if (
          !result.rowCount &&
          !['REFUNDED', 'PARTIALLY_REFUNDED'].includes(row.status)
        )
          throw new ConflictException('Refund not ready');
        if (state === 'SUCCEEDED')
          await client.query(
            'UPDATE payments SET status=$1,updated_at=now() WHERE id=$2',
            [
              amount === row.amount_minor ? 'REFUNDED' : 'PARTIALLY_REFUNDED',
              row.id,
            ],
          );
      } else if (payment && paid) {
        if (
          payment.payment_currency !== 'INR' ||
          row.currency_code !== 'INR' ||
          Math.round(payment.payment_amount * 100) !== row.amount_minor
        )
          throw new BadRequestException('Wrong payment amount');
        if (
          ['SUCCEEDED', 'REFUNDED', 'PARTIALLY_REFUNDED'].includes(row.status)
        )
          return { ignored: true };
        await client.query(
          "UPDATE payments SET status='SUCCEEDED',updated_at=now() WHERE id=$1",
          [row.id],
        );
        await client.query(
          `UPDATE reservations SET status=CASE WHEN status='HOLD' AND hold_expires_at>now()
          THEN 'CONFIRMED'::reservation_status ELSE 'PAYMENT_REVIEW'::reservation_status END,
          updated_at=now() WHERE id=$1 AND booking_provider=$2 AND status IN ('HOLD','EXPIRED','PAYMENT_FAILED')`,
          [row.reservation_id, cashfreeProvider],
        );
      }
      return { received: true };
    });
  }

  async handleStripeWebhook(rawBody: Buffer, signature: string) {
    const event = this.stripe.constructWebhookEvent(rawBody, signature);
    const intent = event.data.object as Stripe.PaymentIntent;

    return this.database.transaction(async (client) => {
      const eventResult = await client.query(
        `INSERT INTO payment_events (provider, provider_event_id, event_type, payload)
         VALUES ('stripe', $1, $2, $3)
         ON CONFLICT (provider_event_id) DO NOTHING
         RETURNING id`,
        [event.id, event.type, event],
      );

      if (!eventResult.rowCount) {
        return { received: true, duplicate: true };
      }

      if (event.type.startsWith('transfer.')) {
        const transfer = event.data.object as Stripe.Transfer;
        const eventType = event.type as string;
        // A transfer is the platform-to-connected-account movement. Stripe
        // emits transfer.created/updated, not transfer.paid/failed; a later
        // transfer.reversed event is the failure state for this ledger.
        const transferStatus =
          eventType === 'transfer.reversed' ||
          transfer.reversed ||
          transfer.amount_reversed > 0
            ? 'FAILED'
            : 'PAID';
        await client.query(
          `UPDATE payout_transfers
           SET provider_transfer_id = COALESCE(provider_transfer_id, $1),
               status = $2,
               failure_message = CASE WHEN $2 = 'FAILED' THEN $3 ELSE NULL END,
               paid_at = CASE WHEN $2 = 'PAID' THEN now() ELSE NULL END,
               updated_at = now()
           WHERE (provider_transfer_id = $1 OR
                (provider_transfer_id IS NULL AND reservation_id::text = $4))
              AND stripe_account_id = $5 AND amount_minor = $6 AND lower(currency_code) = $7
              AND (failure_message IS DISTINCT FROM 'transfer.reversed' OR $2 = 'FAILED')`,
          [
            transfer.id,
            transferStatus,
            transferStatus === 'FAILED' ? 'transfer.reversed' : eventType,
            transfer.metadata?.reservationId ?? null,
            typeof transfer.destination === 'string'
              ? transfer.destination
              : transfer.destination?.id,
            transfer.amount,
            transfer.currency,
          ],
        );
        return { received: true };
      }

      if (event.type.startsWith('refund.')) {
        const refund = event.data.object as Stripe.Refund;
        const refundStatus =
          refund.status === 'succeeded'
            ? 'SUCCEEDED'
            : refund.status === 'pending'
              ? 'PENDING'
              : 'FAILED';
        const refundResult = await client.query<{
          payment_id: string;
          amount_minor: number;
        }>(
          `SELECT payment_id, amount_minor
           FROM payment_refunds
           WHERE provider_refund_id = $1
           FOR UPDATE`,
          [refund.id],
        );
        const storedRefund = refundResult.rows[0];
        if (!storedRefund) {
          return { received: true, ignored: true };
        }

        await client.query(
          `UPDATE payment_refunds
           SET status = $2, failure_message = CASE WHEN $2 = 'FAILED' THEN $3 ELSE NULL END,
               completed_at = CASE WHEN $2 = 'SUCCEEDED' THEN now() ELSE NULL END,
               updated_at = now()
           WHERE provider_refund_id = $1`,
          [refund.id, refundStatus, event.type],
        );
        if (refundStatus === 'SUCCEEDED') {
          await client.query(
            `UPDATE payments SET status = CASE
               WHEN amount_minor = $2 THEN 'REFUNDED'::payment_status
               ELSE 'PARTIALLY_REFUNDED'::payment_status
             END, updated_at = now()
             WHERE id = $1`,
            [storedRefund.payment_id, storedRefund.amount_minor],
          );
        }
        return { received: true };
      }

      const paymentResult = await client.query<PaymentRow>(
        `SELECT id, reservation_id, payer_id, provider, provider_payment_id,
                amount_minor, currency_code, status
         FROM payments
         WHERE provider = 'stripe' AND provider_payment_id = $1
         FOR UPDATE`,
        [intent.id],
      );
      const payment = paymentResult.rows[0];

      if (!payment) {
        return { received: true, ignored: true };
      }

      const nextStatus = this.paymentStatusForEvent(event.type);
      await client.query(
        `UPDATE payments SET status = $2, updated_at = now() WHERE id = $1`,
        [payment.id, nextStatus],
      );

      if (event.type === 'payment_intent.succeeded') {
        await client.query(
          `UPDATE reservations
           SET status = CASE
             WHEN status = 'HOLD'
              AND (hold_expires_at IS NULL OR hold_expires_at > now())
               THEN 'CONFIRMED'::reservation_status
             ELSE 'PAYMENT_REVIEW'::reservation_status
           END,
           updated_at = now()
           WHERE id = $1 AND status IN ('HOLD', 'PAYMENT_REVIEW')`,
          [payment.reservation_id],
        );
      } else if (
        event.type === 'payment_intent.payment_failed' ||
        event.type === 'payment_intent.canceled'
      ) {
        await client.query(
          `UPDATE reservations
           SET status = 'PAYMENT_FAILED', updated_at = now()
           WHERE id = $1 AND status = 'HOLD'`,
          [payment.reservation_id],
        );
      }

      return { received: true };
    });
  }

  private async getReservationPayment(reservationId: string, payerId: string) {
    const result = await this.database.query<ReservationPaymentRow>(
      `SELECT r.id AS reservation_id,
              r.driver_id, r.booking_provider, p.provider,
              r.status AS reservation_status,
              r.hold_expires_at,
              r.price_minor AS amount_minor,
              s.currency_code,
              p.id AS payment_id,
              p.provider_payment_id,
              p.status AS payment_status
       FROM reservations r
       JOIN parking_spaces s ON s.id = r.parking_space_id
       LEFT JOIN payments p ON p.reservation_id = r.id
       WHERE r.id = $1 AND r.driver_id = $2`,
      [reservationId, payerId],
    );

    return result.rows[0];
  }

  private paymentStatus(status: Stripe.PaymentIntent.Status) {
    switch (status) {
      case 'requires_action':
        return 'REQUIRES_ACTION';
      case 'processing':
        return 'PROCESSING';
      case 'succeeded':
        return 'SUCCEEDED';
      case 'canceled':
        return 'CANCELED';
      default:
        return 'REQUIRES_PAYMENT_METHOD';
    }
  }

  private paymentStatusForEvent(eventType: string) {
    switch (eventType) {
      case 'payment_intent.succeeded':
        return 'SUCCEEDED';
      case 'payment_intent.processing':
        return 'PROCESSING';
      case 'payment_intent.payment_failed':
        return 'FAILED';
      case 'payment_intent.canceled':
        return 'CANCELED';
      case 'payment_intent.requires_action':
        return 'REQUIRES_ACTION';
      default:
        return 'REQUIRES_PAYMENT_METHOD';
    }
  }

  private toClientPayment(
    intent: Stripe.PaymentIntent,
    reservation: ReservationPaymentRow,
    payment?: PaymentRow,
  ) {
    return {
      paymentId: payment?.id ?? reservation.payment_id,
      reservationId: reservation.reservation_id,
      provider: 'stripe',
      providerPaymentId: intent.id,
      clientSecret: intent.client_secret,
      status: intent.status,
      amountMinor: intent.amount,
      currencyCode: intent.currency,
    };
  }
}
