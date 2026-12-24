import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DateTime } from 'luxon';
import { DatabaseService } from '../../database/database.service.js';
import {
  AvailabilityInterval,
  AvailabilityService,
  ReservationStatus,
} from './availability.service.js';

interface SpaceRow {
  partial_closures?: { date: string; start: string; end: string }[];
  timezone: string;
  buffer_minutes: number;
}

interface WindowRow {
  weekday: number;
  start_local: string;
  end_local: string;
}

interface ExceptionRow {
  exception_date: string;
  is_available: boolean;
  start_local: string | null;
  end_local: string | null;
}

interface ReservationRow {
  start_at: Date;
  end_at: Date;
  status: ReservationStatus;
}

@Injectable()
export class AvailabilityQueryService {
  constructor(
    private readonly database: DatabaseService,
    private readonly availability: AvailabilityService,
  ) {}

  async getFreeIntervals(spaceId: string, from: string, to: string) {
    const range = this.parseRange(from, to);
    const spaceResult = await this.database.query<SpaceRow>(
      "SELECT timezone,buffer_minutes,partial_closures FROM parking_spaces WHERE id = $1 AND status='PUBLISHED' AND NOT paused",
      [spaceId],
    );

    const space = spaceResult.rows[0];
    if (!space) {
      throw new NotFoundException('Parking space not found');
    }

    const [windowsResult, exceptionsResult, reservationsResult] =
      await Promise.all([
        this.database.query<WindowRow>(
          `SELECT weekday, start_local::text, end_local::text
         FROM availability_windows
         WHERE parking_space_id = $1
         ORDER BY weekday, start_local`,
          [spaceId],
        ),
        this.database.query<ExceptionRow>(
          `SELECT exception_date::text, is_available, start_local::text, end_local::text
         FROM availability_exceptions
         WHERE parking_space_id = $1
           AND exception_date BETWEEN (($2::timestamptz) AT TIME ZONE $4)::date
                                  AND (($3::timestamptz) AT TIME ZONE $4)::date
         ORDER BY exception_date, start_local`,
          [
            spaceId,
            range.from.toISOString(),
            range.to.toISOString(),
            space.timezone,
          ],
        ),
        this.database.query<ReservationRow>(
          `SELECT start_at - make_interval(mins=>$4::int) AS start_at,
                greatest(end_at,coalesce((select departed_at from parking_visits where reservation_id=reservations.id),end_at))+make_interval(mins=>$4::int) AS end_at,
                status
         FROM reservations
         WHERE parking_space_id = $1
           AND status IN ('HOLD', 'CONFIRMED', 'ACTIVE','COMPLETED')
           AND (status <> 'HOLD' OR hold_expires_at IS NULL OR hold_expires_at > now())
           AND start_at < $3::timestamptz + make_interval(mins=>$4::int)
           AND (end_at > $2::timestamptz - make_interval(mins=>$4::int) OR EXISTS(SELECT 1 FROM parking_visits v WHERE v.reservation_id=reservations.id AND v.departed_at>$2::timestamptz-make_interval(mins=>$4::int)))
         ORDER BY start_at`,
          [
            spaceId,
            range.from.toISOString(),
            range.to.toISOString(),
            space.buffer_minutes,
          ],
        ),
      ]);

    const windows = this.expandWindows(
      space.timezone,
      range,
      windowsResult.rows,
      exceptionsResult.rows,
    );
    const reservations = reservationsResult.rows.map((reservation) => ({
      start: reservation.start_at,
      end: reservation.end_at,
      status:
        reservation.status === 'COMPLETED'
          ? ('CONFIRMED' as const)
          : reservation.status,
    }));

    for (const c of space.partial_closures ?? []) {
      const start = DateTime.fromISO(c.date + 'T' + c.start, {
        zone: space.timezone,
      }).toJSDate();
      const end = DateTime.fromISO(c.date + 'T' + c.end, {
        zone: space.timezone,
      }).toJSDate();
      if (start < range.to && end > range.from)
        reservations.push({ start, end, status: 'CONFIRMED' });
    }
    return {
      spaceId,
      from: range.from.toISOString(),
      to: range.to.toISOString(),
      intervals: this.availability.calculateFreeIntervals(
        windows,
        reservations,
      ),
    };
  }

  async isIntervalAvailable(spaceId: string, start: Date, end: Date) {
    const result = await this.getFreeIntervals(
      spaceId,
      start.toISOString(),
      end.toISOString(),
    );

    return result.intervals.some(
      (interval) => interval.start <= start && interval.end >= end,
    );
  }

  private parseRange(from: string, to: string) {
    const fromDate = new Date(from);
    const toDate = new Date(to);

    if (
      Number.isNaN(fromDate.getTime()) ||
      Number.isNaN(toDate.getTime()) ||
      toDate.getTime() - fromDate.getTime() > 366 * 86400000 ||
      fromDate >= toDate
    ) {
      throw new BadRequestException(
        'from and to must be valid ISO dates with from before to',
      );
    }

    return { from: fromDate, to: toDate };
  }

  private expandWindows(
    timezone: string,
    range: { from: Date; to: Date },
    recurringWindows: WindowRow[],
    exceptions: ExceptionRow[],
  ): AvailabilityInterval[] {
    const startDay = DateTime.fromJSDate(range.from)
      .setZone(timezone)
      .startOf('day');
    const endDay = DateTime.fromJSDate(range.to)
      .setZone(timezone)
      .startOf('day');
    if (!startDay.isValid || !endDay.isValid) {
      throw new BadRequestException(
        `Invalid parking-space timezone: ${timezone}`,
      );
    }

    const exceptionsByDate = new Map<string, ExceptionRow[]>();
    for (const exception of exceptions) {
      const entries = exceptionsByDate.get(exception.exception_date) ?? [];
      entries.push(exception);
      exceptionsByDate.set(exception.exception_date, entries);
    }

    const expanded: AvailabilityInterval[] = [];
    let day = startDay;
    while (day <= endDay) {
      const date = day.toISODate();
      if (!date) {
        break;
      }

      const dayExceptions = exceptionsByDate.get(date);
      const dayWindows = dayExceptions
        ? dayExceptions
            .filter((exception) => exception.is_available)
            .map((exception) => ({
              weekday: day.weekday,
              start_local: exception.start_local!,
              end_local: exception.end_local!,
            }))
        : recurringWindows.filter((window) => window.weekday === day.weekday);

      for (const window of dayWindows) {
        const start = this.toZonedDateTime(day, window.start_local);
        const end = this.toZonedDateTime(day, window.end_local);
        const clippedStart = new Date(
          Math.max(start.toMillis(), range.from.getTime()),
        );
        const clippedEnd = new Date(
          Math.min(end.toMillis(), range.to.getTime()),
        );

        if (clippedStart < clippedEnd) {
          expanded.push({ start: clippedStart, end: clippedEnd });
        }
      }

      day = day.plus({ days: 1 });
    }

    return expanded;
  }

  private toZonedDateTime(day: DateTime, localTime: string) {
    const [hour, minute, second = '0'] = localTime.split(':');
    return day.set({
      hour: Number(hour),
      minute: Number(minute),
      second: Number(second),
      millisecond: 0,
    });
  }
}
