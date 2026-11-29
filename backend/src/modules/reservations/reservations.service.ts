import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DatabaseService } from '../../database/database.service.js';
import { AvailabilityQueryService } from '../availability/availability-query.service.js';
import { AuthenticatedUser, UserRole } from '../auth/auth.types.js';
import { CreateHoldDto } from './dto/create-hold.dto.js';

const holdDurationMs = 10 * 60 * 1000;

interface SpaceRow {
  id: string;
  hourly_rate_minor: number;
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
  created_at: Date;
  updated_at: Date;
}

@Injectable()
export class ReservationsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly availability: AvailabilityQueryService,
  ) {}

  async createHold(
    driver: AuthenticatedUser,
    input: CreateHoldDto,
    idempotencyKey?: string,
  ) {
    const startAt = new Date(input.startAt);
    const endAt = new Date(input.endAt);
    this.validateRange(startAt, endAt);

    const normalizedKey = idempotencyKey?.trim() || undefined;
    if (normalizedKey) {
      const existing = await this.findByIdempotencyKey(driver.sub, normalizedKey);
      if (existing) {
        return this.toReservation(existing);
      }
    }

    await this.expireStaleHolds();

    const spaceResult = await this.database.query<SpaceRow>(
      `SELECT id, hourly_rate_minor, currency_code, status
       FROM parking_spaces
       WHERE id = $1`,
      [input.spaceId],
    );
    const space = spaceResult.rows[0];

    if (!space || space.status !== 'PUBLISHED') {
      throw new NotFoundException('Published parking space not found');
    }

    if (!(await this.availability.isIntervalAvailable(input.spaceId, startAt, endAt))) {
      throw new ConflictException('Parking space is not available for the requested time');
    }

    const priceMinor = Math.ceil(
      (space.hourly_rate_minor * (endAt.getTime() - startAt.getTime())) / 3_600_000,
    );
    const holdExpiresAt = new Date(Date.now() + holdDurationMs);

    try {
      const reservation = await this.database.transaction(async (client) => {
        await client.query(
          `UPDATE reservations
           SET status = 'EXPIRED', updated_at = now()
           WHERE status = 'HOLD' AND hold_expires_at <= now()`,
        );

        const result = await client.query<ReservationRow>(
          `INSERT INTO reservations (
             parking_space_id, driver_id, start_at, end_at, reserved_range,
             status, hold_expires_at, price_minor, idempotency_key
           )
           VALUES ($1, $2, $3, $4, tstzrange($3, $4, '[)'),
                   'HOLD', $5, $6, $7)
           RETURNING id, parking_space_id, driver_id, start_at, end_at,
                     status, hold_expires_at, price_minor, created_at, updated_at`,
          [
            input.spaceId,
            driver.sub,
            startAt,
            endAt,
            holdExpiresAt,
            priceMinor,
            normalizedKey ?? null,
          ],
        );

        return result.rows[0];
      });

      return this.toReservation(reservation, space.currency_code);
    } catch (error) {
      if ((error as { code?: string }).code === '23P01') {
        throw new ConflictException('Parking space is no longer available');
      }

      if ((error as { code?: string }).code === '23505' && normalizedKey) {
        const existing = await this.findByIdempotencyKey(driver.sub, normalizedKey);
        if (existing) {
          return this.toReservation(existing, space.currency_code);
        }
      }

      throw error;
    }
  }

  async listMine(driver: AuthenticatedUser) {
    await this.expireStaleHolds();
    const result = await this.database.query<ReservationRow>(
      `SELECT id, parking_space_id, driver_id, start_at, end_at, status,
              hold_expires_at, price_minor, created_at, updated_at
       FROM reservations
       WHERE driver_id = $1
       ORDER BY start_at DESC`,
      [driver.sub],
    );

    return result.rows.map((reservation) => this.toReservation(reservation));
  }

  async cancel(id: string, actor: AuthenticatedUser) {
    await this.expireStaleHolds();
    const result = await this.database.query<ReservationRow>(
      `UPDATE reservations
       SET status = 'CANCELLED', updated_at = now()
       WHERE id = $1
         AND ${actor.role === UserRole.ADMIN ? 'true' : 'driver_id = $2'}
         AND status IN ('HOLD', 'CONFIRMED', 'ACTIVE')
       RETURNING id, parking_space_id, driver_id, start_at, end_at,
                 status, hold_expires_at, price_minor, created_at, updated_at`,
      actor.role === UserRole.ADMIN ? [id] : [id, actor.sub],
    );
    const reservation = result.rows[0];

    if (!reservation) {
      throw new NotFoundException('Cancellable reservation not found');
    }

    return this.toReservation(reservation);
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
              hold_expires_at, price_minor, created_at, updated_at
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
      throw new BadRequestException('startAt and endAt must be valid with startAt before endAt');
    }

    if (startAt <= new Date()) {
      throw new BadRequestException('Reservations must start in the future');
    }
  }

  private toReservation(reservation: ReservationRow, currencyCode = 'EUR') {
    return {
      id: reservation.id,
      spaceId: reservation.parking_space_id,
      driverId: reservation.driver_id,
      startAt: reservation.start_at,
      endAt: reservation.end_at,
      status: reservation.status,
      holdExpiresAt: reservation.hold_expires_at,
      priceMinor: reservation.price_minor,
      currencyCode,
      createdAt: reservation.created_at,
      updatedAt: reservation.updated_at,
    };
  }
}
