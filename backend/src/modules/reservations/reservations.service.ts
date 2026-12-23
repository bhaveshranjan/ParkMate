import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DatabaseService } from '../../database/database.service.js';
import { AvailabilityQueryService } from '../availability/availability-query.service.js';
import { AuthenticatedUser, UserRole } from '../auth/auth.types.js';
import { PaymentsService } from '../payments/payments.service.js';
import { CreateHoldDto } from './dto/create-hold.dto.js';
import {
  cancellationRefundPercent,
  bookingPrice,
  commission,
  DEFAULT_FEE_BPS,
  refundAmountMinor,
} from './booking-policy.js';

const holdDurationMs = 10 * 60 * 1000;

interface SpaceRow {
  id: string;
  owner_id: string;
  hourly_rate_minor: number;
  calendar_version: number;
  paused: boolean;
  currency_code: string;
  status: 'DRAFT' | 'PUBLISHED' | 'SUSPENDED' | 'ARCHIVED';
}

interface ReservationRow {
  id: string;
  parking_space_id: string;
  driver_id: string;
  start_at: Date;
  end_at: Date;
  status: string;
  hold_expires_at: Date | null;
  price_minor: number;
  is_free_booking: boolean;
  list_price_minor: number;
  booking_provider: string;
  booking_fee_minor: number | null;
  cancellation_refund_percent: number | null;
  cancellation_refund_amount_minor: number | null;
  cancelled_at: Date | null;
  created_at: Date;
  updated_at: Date;
  currency_code?: string;
  space_name?: string;
  city?: string;
  driver_display_name?: string;
  driver_email?: string;
  payment_status?: string | null;
  payout_status?: string | null;
  payout_retryable?: boolean;
  payout_amount_minor?: number | null;
  refund_status?: string | null;
}

interface CancellationRow extends ReservationRow {
  currency_code: string;
  payment_id: string | null;
  provider_payment_id: string | null;
  payment_status: string | null;
  paid_amount_minor: number | null;
}

interface RefundRow {
  id: string;
  provider_refund_id: string | null;
  amount_minor: number;
  refund_percent: number;
  status: 'PENDING' | 'SUCCEEDED' | 'FAILED';
}

const offerCount = `SELECT COUNT(*)::text AS count FROM reservations
           WHERE driver_id = $1 AND (list_price_minor > price_minor OR is_free_booking)
             AND status NOT IN ('EXPIRED','PAYMENT_FAILED')
             AND (status <> 'CANCELLED' OR is_free_booking OR EXISTS (
               SELECT 1 FROM payments p WHERE p.reservation_id = reservations.id
               AND p.status IN ('SUCCEEDED', 'REFUNDED', 'PARTIALLY_REFUNDED')
             ))`;
@Injectable()
export class ReservationsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly availability: AvailabilityQueryService,
    private readonly payments: PaymentsService,
  ) {}

  async quote(driver: AuthenticatedUser, input: CreateHoldDto) {
    const start = new Date(input.startAt),
      end = new Date(input.endAt);
    this.validateRange(start, end);
    const r = await this.database.query<SpaceRow>(
      "select hourly_rate_minor,currency_code from parking_spaces where id=$1 and status='PUBLISHED' and not paused",
      [input.spaceId],
    );
    if (!r.rowCount) throw new NotFoundException('Space unavailable');
    const space = r.rows[0];
    const list = Math.ceil(
      (space.hourly_rate_minor * (end.getTime() - start.getTime())) / 3600000,
    );
    const offers = await this.database.query(offerCount, [driver.sub]);
    const min = process.env.PAYMENT_PROVIDER === 'cashfree_sandbox' ? 100 : 0;
    const amount = bookingPrice(
      list,
      Number(offers.rows[0].count),
      space.currency_code,
      min,
    );
    if (!amount.isFreeBooking && amount.priceMinor < min)
      throw new BadRequestException('Minimum paid booking is ₹1.');
    return {
      ...amount,
      list,
      refundPercent: cancellationRefundPercent(
        (start.getTime() - Date.now()) / 60000,
      ),
    };
  }
  async createHold(
    driver: AuthenticatedUser,
    input: CreateHoldDto,
    idempotencyKey?: string,
  ) {
    const startAt = new Date(input.startAt);
    const endAt = new Date(input.endAt);
    this.validateRange(startAt, endAt);

    const normalizedKey = idempotencyKey?.trim() || undefined;
    const replay = (row: ReservationRow) => {
      if (
        row.parking_space_id !== input.spaceId ||
        row.start_at.getTime() !== startAt.getTime() ||
        row.end_at.getTime() !== endAt.getTime()
      ) {
        throw new ConflictException(
          'This request key belongs to a different booking',
        );
      }
      return this.toReservation(row);
    };
    if (normalizedKey) {
      const existing = await this.findByIdempotencyKey(
        driver.sub,
        normalizedKey,
      );
      if (existing) {
        return replay(existing);
      }
    }

    await this.expireStaleHolds();

    const spaceResult = await this.database.query<SpaceRow>(
      `SELECT id, owner_id, hourly_rate_minor, currency_code, status, calendar_version, paused
       FROM parking_spaces
       WHERE id = $1`,
      [input.spaceId],
    );
    const space = spaceResult.rows[0];

    if (space?.owner_id === driver.sub) {
      throw new BadRequestException('You cannot book your own parking space');
    }
    if (!space || space.paused || space.status !== 'PUBLISHED') {
      throw new NotFoundException('Published parking space not found');
    }

    if (
      !(await this.availability.isIntervalAvailable(
        input.spaceId,
        startAt,
        endAt,
      ))
    ) {
      if (normalizedKey) {
        const previous = await this.findByIdempotencyKey(
          driver.sub,
          normalizedKey,
        );
        if (previous) return replay(previous);
      }
      throw new ConflictException(
        'Parking space is not available for the requested time',
      );
    }

    const listPriceMinor = Math.ceil(
      (space.hourly_rate_minor * (endAt.getTime() - startAt.getTime())) /
        3_600_000,
    );
    const holdExpiresAt = new Date(Date.now() + holdDurationMs);

    try {
      const reservation = await this.database.transaction(async (client) => {
        // Serialise the promotion counter per driver so concurrent holds cannot
        // allocate more than the first ten discounts.
        await client.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [
          driver.sub,
        ]);
        await client.query(
          `UPDATE reservations
           SET status = 'EXPIRED', updated_at = now()
           WHERE status = 'HOLD' AND hold_expires_at <= now()`,
        );

        // Serialise buffered holds and calendar edits per space after the driver lock.
        const locked = await client.query(
          'SELECT calendar_version,paused,status,hourly_rate_minor,buffer_minutes FROM parking_spaces WHERE id=$1 FOR UPDATE',
          [space.id],
        );
        const fresh = locked.rows[0];
        if (
          !fresh ||
          fresh.paused ||
          fresh.status !== 'PUBLISHED' ||
          fresh.calendar_version !== space.calendar_version ||
          fresh.hourly_rate_minor !== space.hourly_rate_minor
        )
          throw new ConflictException('Space changed. Refresh availability.');
        if (fresh.buffer_minutes) {
          const busy = await client.query(
            `SELECT r.id FROM reservations r LEFT JOIN parking_visits v on r.id=v.reservation_id
          WHERE parking_space_id=$1 AND status in ('HOLD','CONFIRMED','ACTIVE','COMPLETED')
          AND start_at<$3::timestamptz+make_interval(mins=>$4::int) AND greatest(end_at,v.departed_at)>$2::timestamptz-make_interval(mins=>$4::int)
          AND NOT (driver_id=$5 AND idempotency_key IS NOT NULL AND idempotency_key is not distinct from $6)`,
            [
              space.id,
              startAt,
              endAt,
              fresh.buffer_minutes,
              driver.sub,
              normalizedKey ?? null,
            ],
          );
          if (busy.rowCount)
            throw new ConflictException(
              'Space needs handover time. Refresh availability.',
            );
        }
        const offers = await client.query<{ count: string }>(offerCount, [
          driver.sub,
        ]);
        const provider = process.env.PAYMENT_PROVIDER ?? 'stripe';
        const minimumCharge = provider === 'cashfree_sandbox' ? 100 : 0;
        const { isFreeBooking, priceMinor } = bookingPrice(
          listPriceMinor,
          Number(offers.rows[0].count),
          space.currency_code,
          minimumCharge,
        );
        if (input.expectedMinor != null && priceMinor !== input.expectedMinor)
          throw new ConflictException('Price changed. Review the quote again.');
        if (!isFreeBooking && priceMinor < minimumCharge) {
          throw new BadRequestException(
            'Choose a longer stay. The minimum paid booking is ₹1.',
          );
        }
        const fee = commission(
          listPriceMinor,
          Number(process.env.PLATFORM_FEE_BPS || DEFAULT_FEE_BPS),
        );
        const status = isFreeBooking ? 'CONFIRMED' : 'HOLD';

        const result = await client.query<ReservationRow>(
          `INSERT INTO reservations (
             parking_space_id, driver_id, start_at, end_at, reserved_range,
             status, hold_expires_at, price_minor, is_free_booking,
             list_price_minor, idempotency_key, booking_provider, booking_fee_minor
           )
           VALUES ($1, $2, $3, $4, tstzrange($3, $4, '[)'),
                   $5, CASE WHEN $8 THEN NULL::timestamptz ELSE $6::timestamptz END,
                   $7, $8, $9, $10, $11, $12)
           RETURNING id, parking_space_id, driver_id, start_at, end_at,
                     status, hold_expires_at, price_minor, is_free_booking,
                     list_price_minor, booking_provider, booking_fee_minor, cancellation_refund_percent,
                     cancellation_refund_amount_minor, cancelled_at,
                     created_at, updated_at`,
          [
            input.spaceId,
            driver.sub,
            startAt,
            endAt,
            status,
            holdExpiresAt,
            priceMinor,
            isFreeBooking,
            listPriceMinor,
            normalizedKey ?? null,
            provider,
            fee,
          ],
        );

        return result.rows[0];
      });

      return this.toReservation(reservation, space.currency_code);
    } catch (error) {
      const code = (error as { code?: string }).code;
      if ((code === '23505' || code === '23P01') && normalizedKey) {
        const existing = await this.findByIdempotencyKey(
          driver.sub,
          normalizedKey,
        );
        if (existing) {
          return replay(existing);
        }
      }

      if (code === '23P01') {
        throw new ConflictException('Parking space is no longer available');
      }
      throw error;
    }
  }

  async listMine(driver: AuthenticatedUser) {
    await this.expireStaleHolds();
    const result = await this.database.query<ReservationRow>(
      `SELECT r.id, r.parking_space_id, r.driver_id, r.start_at, r.end_at, r.status,
              r.hold_expires_at, r.price_minor, r.is_free_booking, r.list_price_minor, r.booking_provider, r.booking_fee_minor,
              r.cancellation_refund_percent, r.cancellation_refund_amount_minor,
              r.cancelled_at, r.created_at, r.updated_at,
              s.name AS space_name, s.city, s.currency_code,
              p.status AS payment_status, pr.status AS refund_status
       FROM reservations r
       JOIN parking_spaces s ON s.id = r.parking_space_id
       LEFT JOIN payments p ON p.reservation_id = r.id
       LEFT JOIN payment_refunds pr ON pr.reservation_id = r.id
       WHERE r.driver_id = $1
       ORDER BY r.start_at DESC`,
      [driver.sub],
    );

    return result.rows.map((reservation) => this.toReservation(reservation));
  }

  async listHostReservations(actor: AuthenticatedUser) {
    await this.expireStaleHolds();
    const result = await this.database.query<ReservationRow>(
      `SELECT r.id, r.parking_space_id, r.driver_id, r.start_at, r.end_at, r.status,
              r.hold_expires_at, r.price_minor, r.is_free_booking, r.list_price_minor, r.booking_provider, r.booking_fee_minor,
              r.cancellation_refund_percent, r.cancellation_refund_amount_minor,
              r.cancelled_at, r.created_at, r.updated_at,
              s.name AS space_name, s.city, s.currency_code,
              d.display_name AS driver_display_name, d.email AS driver_email,
              p.status AS payment_status, pt.status AS payout_status,
              (pt.status = 'FAILED' AND pt.provider_transfer_id IS NULL
               AND pt.failure_message = 'insufficient_balance') AS payout_retryable,
              pt.amount_minor AS payout_amount_minor, pr.status AS refund_status
       FROM reservations r
       JOIN parking_spaces s ON s.id = r.parking_space_id
       JOIN users d ON d.id = r.driver_id
       LEFT JOIN payments p ON p.reservation_id = r.id
       LEFT JOIN payout_transfers pt ON pt.reservation_id = r.id
       LEFT JOIN payment_refunds pr ON pr.reservation_id = r.id
       WHERE ${actor.role === UserRole.ADMIN ? 'true' : 's.owner_id = $1'}
       ORDER BY r.start_at DESC`,
      actor.role === UserRole.ADMIN ? [] : [actor.sub],
    );

    return result.rows.map((reservation) => this.toReservation(reservation));
  }

  async cancel(id: string, actor: AuthenticatedUser) {
    await this.expireStaleHolds();
    const context = await this.database.transaction(async (client) => {
      const result = await client.query<CancellationRow>(
        `SELECT r.id, r.parking_space_id, r.driver_id, r.start_at, r.end_at,
                r.status, r.hold_expires_at, r.price_minor, r.is_free_booking,
                r.list_price_minor, r.booking_provider, r.booking_fee_minor, r.cancellation_refund_percent,
                r.cancellation_refund_amount_minor, r.cancelled_at,
                r.created_at, r.updated_at, s.currency_code,
                p.id AS payment_id, p.provider_payment_id,
                p.status AS payment_status, p.amount_minor AS paid_amount_minor
         FROM reservations r
         JOIN parking_spaces s ON s.id = r.parking_space_id
         LEFT JOIN payments p ON p.reservation_id = r.id
         WHERE r.id = $1
           AND ${actor.role === UserRole.ADMIN ? 'true' : 'r.driver_id = $2'}
         FOR UPDATE OF r`,
        actor.role === UserRole.ADMIN ? [id] : [id, actor.sub],
      );
      const reservation = result.rows[0];

      if (
        !reservation ||
        !['HOLD', 'CONFIRMED', 'ACTIVE'].includes(reservation.status)
      ) {
        throw new NotFoundException('Cancellable reservation not found');
      }

      const minutesUntilStart =
        (reservation.start_at.getTime() - Date.now()) / 60_000;
      const refundPercent = cancellationRefundPercent(minutesUntilStart);
      if (refundPercent === null) {
        throw new ConflictException(
          'Cancellation is not allowed less than one hour before the reservation starts',
        );
      }

      if (reservation.payment_status === 'PROCESSING') {
        throw new ConflictException(
          'Cancellation is temporarily unavailable while payment is processing',
        );
      }

      const refundAmount =
        reservation.payment_status === 'SUCCEEDED' &&
        reservation.paid_amount_minor
          ? refundAmountMinor(reservation.paid_amount_minor, refundPercent)
          : 0;
      let refund: RefundRow | null = null;

      if (
        reservation.payment_id &&
        reservation.provider_payment_id &&
        refundAmount > 0
      ) {
        const inserted = await client.query<RefundRow>(
          `INSERT INTO payment_refunds (
             reservation_id, payment_id, amount_minor, refund_percent, status
           )
           VALUES ($1, $2, $3, $4, 'PENDING')
           ON CONFLICT (reservation_id) DO UPDATE
             SET amount_minor = EXCLUDED.amount_minor,
                 refund_percent = EXCLUDED.refund_percent,
                 status = CASE
                   WHEN payment_refunds.status = 'FAILED' THEN 'PENDING'
                   ELSE payment_refunds.status
                 END,
                 failure_message = NULL,
                 updated_at = now()
           RETURNING id, provider_refund_id, amount_minor, refund_percent, status`,
          [reservation.id, reservation.payment_id, refundAmount, refundPercent],
        );
        refund = inserted.rows[0] ?? null;
        if (!refund) {
          const existing = await client.query<RefundRow>(
            `SELECT id, provider_refund_id, amount_minor, refund_percent, status
             FROM payment_refunds WHERE reservation_id = $1`,
            [reservation.id],
          );
          refund = existing.rows[0] ?? null;
        }
      }

      return { reservation, refund, refundPercent, refundAmount };
    });

    let refundStatus: string | null = null;
    if (context.refund && context.reservation.provider_payment_id) {
      try {
        const providerRefund = await this.payments.createRefund({
          paymentIntentId: context.reservation.provider_payment_id,
          provider: context.reservation.booking_provider,
          amountMinor: context.refund.amount_minor,
          reservationId: context.reservation.id,
          idempotencyKey: `parkmate-refund-${context.reservation.id}-${context.refund.amount_minor}`,
        });
        refundStatus =
          providerRefund.status === 'succeeded'
            ? 'SUCCEEDED'
            : providerRefund.status === 'pending'
              ? 'PENDING'
              : 'FAILED';

        if (refundStatus === 'FAILED') {
          throw new ConflictException(
            'Payment provider could not create the refund',
          );
        }

        await this.database.transaction(async (client) => {
          await client.query(
            `UPDATE payment_refunds
             SET provider_refund_id = $2, status = $3,
                 failure_message = NULL,
                 completed_at = CASE WHEN $3 = 'SUCCEEDED' THEN now() ELSE NULL END,
                 updated_at = now()
             WHERE id = $1`,
            [context.refund!.id, providerRefund.id, refundStatus],
          );
          if (refundStatus === 'SUCCEEDED') {
            await client.query(
              `UPDATE payments SET status = CASE
                 WHEN amount_minor = $2 THEN 'REFUNDED'::payment_status
                 ELSE 'PARTIALLY_REFUNDED'::payment_status
               END, updated_at = now()
               WHERE id = $1`,
              [context.reservation.payment_id, context.refund!.amount_minor],
            );
          }
          await client.query(
            `UPDATE reservations
             SET status = 'CANCELLED', cancellation_refund_percent = $2,
                 cancellation_refund_amount_minor = $3, cancelled_at = now(),
                 updated_at = now()
             WHERE id = $1`,
            [
              context.reservation.id,
              context.refundPercent,
              context.refundAmount,
            ],
          );
        });
      } catch (error) {
        await this.database.query(
          `UPDATE payment_refunds
           SET status = 'FAILED', failure_message = $2, updated_at = now()
           WHERE id = $1`,
          [
            context.refund.id,
            error instanceof Error ? error.message : String(error),
          ],
        );
        throw error;
      }
    } else {
      await this.database.query(
        `UPDATE reservations
         SET status = 'CANCELLED', cancellation_refund_percent = $2,
             cancellation_refund_amount_minor = $3, cancelled_at = now(),
             updated_at = now()
         WHERE id = $1`,
        [context.reservation.id, context.refundPercent, context.refundAmount],
      );
    }

    return this.toReservation(
      {
        ...context.reservation,
        status: 'CANCELLED',
        cancellation_refund_percent: context.refundPercent,
        cancellation_refund_amount_minor: context.refundAmount,
        cancelled_at: new Date(),
        updated_at: new Date(),
      },
      context.reservation.currency_code,
      refundStatus,
    );
  }

  private async expireStaleHolds() {
    await this.database.query(
      `UPDATE reservations
       SET status = 'EXPIRED', updated_at = now()
       WHERE status = 'HOLD' AND hold_expires_at <= now()`,
    );
  }

  private async findByIdempotencyKey(driverId: string, idempotencyKey: string) {
    const result = await this.database.query<ReservationRow>(
      `SELECT id, parking_space_id, driver_id, start_at, end_at, status,
              hold_expires_at, price_minor, is_free_booking, list_price_minor, booking_provider, booking_fee_minor,
              cancellation_refund_percent, cancellation_refund_amount_minor,
              cancelled_at, created_at, updated_at
       FROM reservations
       WHERE driver_id = $1 AND idempotency_key = $2`,
      [driverId, idempotencyKey],
    );

    return result.rows[0];
  }

  private validateRange(startAt: Date, endAt: Date) {
    if (
      Number.isNaN(startAt.getTime()) ||
      Number.isNaN(endAt.getTime()) ||
      startAt >= endAt
    ) {
      throw new BadRequestException(
        'startAt and endAt must be valid with startAt before endAt',
      );
    }

    if (endAt.getTime() - startAt.getTime() < 10 * 60_000) {
      throw new BadRequestException(
        'Reservations must last at least 10 minutes',
      );
    }
    if (startAt <= new Date()) {
      throw new BadRequestException('Reservations must start in the future');
    }
  }

  private toReservation(
    reservation: ReservationRow,
    currencyCode = 'INR',
    refundStatus: string | null = null,
  ) {
    const canCancel = ['HOLD', 'CONFIRMED', 'ACTIVE'].includes(
      reservation.status,
    );
    const previewPercent = canCancel
      ? cancellationRefundPercent(
          (reservation.start_at.getTime() - Date.now()) / 60_000,
        )
      : null;
    const effectiveRefundPercent =
      reservation.cancellation_refund_percent ?? previewPercent;
    const effectiveRefundAmount =
      reservation.cancellation_refund_amount_minor ??
      (effectiveRefundPercent === null
        ? null
        : refundAmountMinor(reservation.price_minor, effectiveRefundPercent));

    return {
      id: reservation.id,
      spaceId: reservation.parking_space_id,
      driverId: reservation.driver_id,
      startAt: reservation.start_at,
      endAt: reservation.end_at,
      status: reservation.status,
      holdExpiresAt: reservation.hold_expires_at,
      priceMinor: reservation.price_minor,
      listPriceMinor: reservation.list_price_minor,
      discountMinor: reservation.list_price_minor - reservation.price_minor,
      platformFeeMinor: reservation.booking_fee_minor,
      bookingProvider: reservation.booking_provider,
      isFreeBooking: reservation.is_free_booking,
      spaceName: reservation.space_name ?? null,
      city: reservation.city ?? null,
      driverName: reservation.driver_display_name ?? null,
      driverEmail: reservation.driver_email ?? null,
      paymentStatus: reservation.payment_status ?? null,
      payoutStatus: reservation.payout_status ?? null,
      payoutRetryable: reservation.payout_retryable ?? false,
      payoutAmountMinor: reservation.payout_amount_minor ?? null,
      cancellationAllowed: previewPercent !== null,
      cancellationRefundPercent: effectiveRefundPercent,
      cancellationRefundAmountMinor: effectiveRefundAmount,
      cancelledAt: reservation.cancelled_at,
      refundStatus: refundStatus ?? reservation.refund_status ?? null,
      currencyCode: reservation.currency_code ?? currencyCode,
      createdAt: reservation.created_at,
      updatedAt: reservation.updated_at,
    };
  }
}
