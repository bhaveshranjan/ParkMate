import {
  CashfreeGateway,
  cashfreeProvider,
} from '../payments/cashfree.gateway.js';
import { commission } from '../reservations/booking-policy.js';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConnectService } from '../connect/connect.service.js';
import { Interval } from '@nestjs/schedule';
import { DatabaseService } from '../../database/database.service.js';
import { AuthenticatedUser } from '../auth/auth.types.js';
import { StripeConnectGateway } from '../connect/stripe-connect.gateway.js';

interface DueReservationRow {
  id: string;
  end_at: Date;
}

interface TransferRow {
  id: string;
  reservation_id: string;
  host_id: string;
  stripe_account_id: string;
  provider_transfer_id: string | null;
  amount_minor: number;
  platform_fee_minor: number;
  currency_code: string;
  status: 'PENDING' | 'PAID' | 'FAILED';
  failure_message: string | null;
  paid_at: Date | null;
}

export interface TransferResponse {
  id: string;
  reservationId: string;
  status: string;
  amountMinor: number;
  platformFeeMinor: number;
  currencyCode: string;
  providerTransferId: string | null;
}

export interface HostEarningsResponse {
  cashfreeSandbox: boolean;
  sandboxVendorReady: boolean;
  summary: {
    grossBookedMinor: number;
    awaitingReleaseMinor: number;
    paidMinor: number;
    pendingMinor: number;
    failedMinor: number;
    platformFeeMinor: number;
  };
  transfers: Array<
    TransferResponse & {
      spaceName: string;
      startAt: Date;
      endAt: Date;
    }
  >;
}

@Injectable()
export class PayoutsService {
  private readonly logger = new Logger(PayoutsService.name);

  constructor(
    private readonly database: DatabaseService,
    private readonly stripe: StripeConnectGateway,
    private readonly connect: ConnectService,
    private readonly cashfree: CashfreeGateway,
  ) {}

  @Interval(60_000)
  async runLocalSchedule() {
    if (
      !process.env.VERCEL &&
      (process.env.STRIPE_SECRET_KEY?.includes('_test_') ||
        process.env.PAYMENT_PROVIDER === cashfreeProvider)
    ) {
      await this.releaseDueTransfers();
    }
  }

  async releaseDueTransfers() {
    await this.database.query(
      `UPDATE reservations SET status = 'COMPLETED', updated_at = now()
       WHERE status IN ('CONFIRMED','ACTIVE') AND end_at <= now()`,
    );
    const due = await this.database.query<DueReservationRow>(
      `SELECT r.id, r.end_at FROM reservations r
       JOIN parking_spaces s ON s.id = r.parking_space_id
       JOIN users u ON u.id = s.owner_id
       LEFT JOIN payout_transfers pt ON pt.reservation_id = r.id
       LEFT JOIN payments p ON p.reservation_id = r.id AND p.provider=r.booking_provider
       WHERE r.status = 'COMPLETED' AND r.end_at <= now()
         AND ((r.booking_provider='stripe' AND u.stripe_connect_account_id IS NOT NULL AND $1)
              OR (r.booking_provider='cashfree_sandbox' AND s.owner_id::text = ANY($2::text[]))) AND u.account_status = 'ACTIVE'
         AND s.owner_id <> r.driver_id AND r.list_price_minor > 0
         AND (r.is_free_booking OR p.status = 'SUCCEEDED')
         AND (pt.id IS NULL OR (pt.status = 'FAILED' AND pt.provider_transfer_id IS NULL
              AND pt.failure_message = 'insufficient_balance'))
       ORDER BY r.updated_at, r.id LIMIT 50`,
      [
        /^(sk|rk)_test_/.test(process.env.STRIPE_SECRET_KEY ?? ''),
        Object.keys(JSON.parse(process.env.CASHFREE_SANDBOX_VENDORS || '{}')),
      ],
    );
    let released = 0;
    for (const reservation of due.rows) {
      try {
        const result = await this.createTransfer(reservation.id);
        if (result.status === 'PAID') released++;
      } catch {
        this.logger.warn(
          `Host transfer deferred for reservation ${reservation.id}`,
        );
        await this.database.query(
          "UPDATE reservations SET updated_at = now() WHERE id = $1 AND status = 'COMPLETED'",
          [reservation.id],
        );
      }
    }
    return { checked: due.rows.length, released };
  }

  async completeReservation(reservationId: string, actor: AuthenticatedUser) {
    const result = await this.database.query<DueReservationRow>(
      `UPDATE reservations r
       SET status = 'COMPLETED', updated_at = now()
       FROM parking_spaces s
       WHERE r.id = $1
         AND r.parking_space_id = s.id
         AND r.status IN ('CONFIRMED','ACTIVE')
         AND r.end_at <= now()
         AND ($2 = 'ADMIN' OR ($2 = 'HOST' AND s.owner_id = $3))
       RETURNING r.id`,
      [reservationId, actor.role, actor.sub],
    );

    if (!result.rowCount) {
      throw new NotFoundException(
        'Completed reservation not found or not eligible for release',
      );
    }

    return this.createTransfer(reservationId);
  }

  async retryTransfer(reservationId: string, actor: AuthenticatedUser) {
    const result = await this.database.query<DueReservationRow>(
      `SELECT r.id
       FROM reservations r
       JOIN parking_spaces s ON s.id = r.parking_space_id
       WHERE r.id = $1
         AND r.status = 'COMPLETED'
         AND ($2 = 'ADMIN' OR ($2 = 'HOST' AND s.owner_id = $3))`,
      [reservationId, actor.role, actor.sub],
    );

    if (!result.rowCount) {
      throw new NotFoundException('Completed reservation not found');
    }

    return this.createTransfer(reservationId);
  }

  async listHostEarnings(
    actor: AuthenticatedUser,
  ): Promise<HostEarningsResponse> {
    const scope = actor.role === 'ADMIN' ? '' : 'WHERE s.owner_id = $1';
    const values = actor.role === 'ADMIN' ? [] : [actor.sub];
    const summaryResult = await this.database.query<{
      gross_booked_minor: number;
      awaiting_release_minor: number;
      paid_minor: number;
      pending_minor: number;
      failed_minor: number;
      platform_fee_minor: number;
    }>(
      `SELECT
         COALESCE(SUM(r.list_price_minor) FILTER (
           WHERE r.status IN ('CONFIRMED', 'ACTIVE', 'COMPLETED')
         ), 0)::int AS gross_booked_minor,
         COALESCE(SUM(r.list_price_minor) FILTER (
           WHERE r.status IN ('CONFIRMED', 'ACTIVE','COMPLETED') AND pt.id IS NULL
         ),0)::int AS awaiting_release_minor,
         COALESCE(SUM(pt.amount_minor) FILTER (WHERE pt.status = 'PAID'), 0)::int AS paid_minor,
         COALESCE(SUM(pt.amount_minor) FILTER (WHERE pt.status = 'PENDING'), 0)::int AS pending_minor,
         COALESCE(SUM(pt.amount_minor) FILTER (WHERE pt.status = 'FAILED'), 0)::int AS failed_minor,
         COALESCE(SUM(pt.platform_fee_minor), 0)::int AS platform_fee_minor
       FROM reservations r
       JOIN parking_spaces s ON s.id = r.parking_space_id
       LEFT JOIN payout_transfers pt ON pt.reservation_id = r.id
       ${scope}`,
      values,
    );

    const transferResult = await this.database.query<
      TransferRow & {
        space_name: string;
        start_at: Date;
        end_at: Date;
      }
    >(
      `SELECT pt.id, pt.reservation_id, pt.host_id, pt.stripe_account_id,
              pt.provider_transfer_id, pt.amount_minor, pt.platform_fee_minor,
              pt.currency_code, pt.status, pt.failure_message, pt.paid_at,
              s.name AS space_name, r.start_at, r.end_at
       FROM payout_transfers pt
       JOIN reservations r ON r.id = pt.reservation_id
       JOIN parking_spaces s ON s.id = r.parking_space_id
       ${scope}
       ORDER BY pt.created_at DESC
       LIMIT 100`,
      values,
    );

    const summary = summaryResult.rows[0] ?? {
      gross_booked_minor: 0,
      awaiting_release_minor: 0,
      paid_minor: 0,
      pending_minor: 0,
      failed_minor: 0,
      platform_fee_minor: 0,
    };

    return {
      cashfreeSandbox: process.env.PAYMENT_PROVIDER === cashfreeProvider,
      sandboxVendorReady:
        process.env.PAYMENT_PROVIDER === cashfreeProvider &&
        !!this.cashfree.vendor(actor.sub),
      summary: {
        grossBookedMinor: summary.gross_booked_minor,
        awaitingReleaseMinor: summary.awaiting_release_minor,
        paidMinor: summary.paid_minor,
        pendingMinor: summary.pending_minor,
        failedMinor: summary.failed_minor,
        platformFeeMinor: summary.platform_fee_minor,
      },
      transfers: transferResult.rows.map((transfer) => ({
        ...this.toResponse(transfer),
        spaceName: transfer.space_name,
        startAt: transfer.start_at,
        endAt: transfer.end_at,
      })),
    };
  }

  private async createTransfer(
    reservationId: string,
  ): Promise<TransferResponse> {
    const reservation = await this.getTransferContext(reservationId);
    if (!reservation) {
      throw new NotFoundException('Transfer-ready reservation not found');
    }

    if (
      !reservation.is_free_booking &&
      reservation.payment_status !== 'SUCCEEDED'
    ) {
      throw new ConflictException(
        'Only successfully paid reservations can be released',
      );
    }

    const previous = await this.findTransfer(reservationId);
    if (
      previous &&
      (previous.provider_transfer_id || previous.status !== 'FAILED')
    ) {
      return this.toResponse(previous);
    }
    const sandbox = reservation.booking_provider === cashfreeProvider;
    const vendor = sandbox ? this.cashfree.vendor(reservation.host_id) : null;
    if (sandbox && (!vendor || reservation.currency_code !== 'INR'))
      throw new ConflictException(
        'Map a Cashfree sandbox vendor to this host first.',
      );
    if (!sandbox) {
      if (!reservation.stripe_account_id) {
        throw new ConflictException(
          'Booking completed. Set up Stripe payouts to receive your earnings.',
        );
      }
      const readiness = await this.connect.getStatus({
        sub: reservation.host_id,
      });
      if (
        !readiness.readyForTransfers ||
        readiness.accountId !== reservation.stripe_account_id
      ) {
        throw new ConflictException(
          'Booking completed. Finish Stripe verification before requesting a transfer.',
        );
      }
    }
    const platformFeeMinor =
      reservation.booking_fee_minor ??
      commission(reservation.amount_minor, this.platformFeeBps());
    const transferAmountMinor = reservation.amount_minor - platformFeeMinor;
    if (transferAmountMinor <= 0) {
      throw new BadRequestException(
        'Platform fee leaves no transferable host amount',
      );
    }

    const inserted = await this.database.query<TransferRow>(
      `INSERT INTO payout_transfers (
         reservation_id, host_id, stripe_account_id, amount_minor,
         platform_fee_minor, currency_code, status, cashfree_vendor_id
       )
       VALUES ($1, $2, $3, $4, $5, $6, 'PENDING', $7)
       ON CONFLICT (reservation_id) DO UPDATE SET status = 'PENDING',
         failure_message = NULL, updated_at = now()
       WHERE payout_transfers.status = 'FAILED'
         AND payout_transfers.provider_transfer_id IS NULL
         AND payout_transfers.stripe_account_id = EXCLUDED.stripe_account_id
         AND payout_transfers.failure_message = 'insufficient_balance'
       RETURNING id, reservation_id, host_id, stripe_account_id,
                 provider_transfer_id, amount_minor, platform_fee_minor,
                 currency_code, status, failure_message, paid_at`,
      [
        reservation.id,
        reservation.host_id,
        sandbox ? null : reservation.stripe_account_id,
        transferAmountMinor,
        platformFeeMinor,
        reservation.currency_code,
        vendor,
      ],
    );

    const payout = inserted.rows[0] ?? (await this.findTransfer(reservationId));
    if (!payout) {
      throw new ConflictException('Payout transfer could not be initialized');
    }
    if (!inserted.rowCount) {
      return this.toResponse(payout);
    }

    try {
      const transfer = vendor
        ? await this.cashfree.transfer(
            vendor,
            payout.amount_minor,
            reservationId,
          )
        : await this.stripe.createTransfer({
            amountMinor: payout.amount_minor,
            currencyCode: payout.currency_code,
            destinationAccountId: payout.stripe_account_id,
            reservationId,
            idempotencyKey: `parkmate-transfer-${reservationId}`,
          });
      const updated = await this.database.query<TransferRow>(
        `UPDATE payout_transfers
         SET provider_transfer_id = $2, status = 'PAID',
             failure_message = NULL, paid_at = now(), updated_at = now()
         WHERE id = $1 AND status = 'PENDING' AND provider_transfer_id IS NULL
         RETURNING id, reservation_id, host_id, stripe_account_id,
                   provider_transfer_id, amount_minor, platform_fee_minor,
                   currency_code, status, failure_message, paid_at`,
        [payout.id, transfer.id],
      );
      return this.toResponse(
        updated.rows[0] ?? (await this.findTransfer(reservationId)) ?? payout,
      );
    } catch (error) {
      // A network error might follow a successful transfer. Only retry explicit balance failures.
      const insufficient =
        (error as { code?: string })?.code === 'balance_insufficient';
      await this.database.query(
        `UPDATE payout_transfers SET status = 'FAILED', failure_message = $2, updated_at = now()
         WHERE id = $1 AND provider_transfer_id IS NULL AND status = 'PENDING'`,
        [payout.id, insufficient ? 'insufficient_balance' : 'review_required'],
      );
      throw new ConflictException(
        insufficient
          ? 'Platform balance is insufficient. Transfer will be retried.'
          : 'Transfer needs review. Contact ParkMate support.',
      );
    }
  }

  private async getTransferContext(reservationId: string) {
    const result = await this.database.query<{
      id: string;
      host_id: string;
      stripe_account_id: string | null;
      stripe_connect_transfers_status: string | null;
      stripe_connect_payouts_status: string | null;
      booking_provider: string;
      booking_fee_minor: number | null;
      is_free_booking: boolean;
      amount_minor: number;
      currency_code: string;
      payment_status: string;
    }>(
      `SELECT r.id, s.owner_id AS host_id, u.stripe_connect_account_id AS stripe_account_id,
              u.stripe_connect_transfers_status, u.stripe_connect_payouts_status,
              r.booking_provider, r.booking_fee_minor,r.is_free_booking, r.list_price_minor AS amount_minor, s.currency_code,
              p.status AS payment_status
       FROM reservations r
       JOIN parking_spaces s ON s.id = r.parking_space_id
       JOIN users u ON u.id = s.owner_id
       LEFT JOIN payments p ON p.reservation_id = r.id AND p.provider=r.booking_provider
       WHERE r.id = $1 AND r.status = 'COMPLETED' AND r.end_at <= now()
         AND s.owner_id <> r.driver_id AND u.account_status = 'ACTIVE'`,
      [reservationId],
    );
    return result.rows[0];
  }

  private async findTransfer(reservationId: string) {
    const result = await this.database.query<TransferRow>(
      `SELECT id, reservation_id, host_id, stripe_account_id,
              provider_transfer_id, amount_minor, platform_fee_minor,
              currency_code, status, failure_message, paid_at
       FROM payout_transfers WHERE reservation_id = $1`,
      [reservationId],
    );
    return result.rows[0];
  }

  private platformFeeBps() {
    const value = Number(process.env.PLATFORM_FEE_BPS ?? 0);
    if (!Number.isInteger(value) || value < 0 || value > 10_000) {
      throw new BadRequestException(
        'PLATFORM_FEE_BPS must be an integer between 0 and 10000',
      );
    }
    return value;
  }

  private toResponse(transfer: TransferRow): TransferResponse {
    return {
      id: transfer.id,
      reservationId: transfer.reservation_id,
      status: transfer.status,
      amountMinor: transfer.amount_minor,
      platformFeeMinor: transfer.platform_fee_minor,
      currencyCode: transfer.currency_code,
      providerTransferId: transfer.provider_transfer_id,
    };
  }
}
