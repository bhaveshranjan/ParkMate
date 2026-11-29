import { Injectable } from '@nestjs/common';

export interface AvailabilityInterval {
  start: Date;
  end: Date;
}

export type ReservationStatus =
  | 'HOLD'
  | 'CONFIRMED'
  | 'ACTIVE'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'EXPIRED'
  | 'PAYMENT_FAILED'
  | 'DISPUTED';

export interface AvailabilityReservation extends AvailabilityInterval {
  status: ReservationStatus;
}

const blockingStatuses = new Set<ReservationStatus>([
  'HOLD',
  'CONFIRMED',
  'ACTIVE',
]);

function overlaps(left: AvailabilityInterval, right: AvailabilityInterval) {
  return left.start < right.end && right.start < left.end;
}

function mergeIntervals(intervals: AvailabilityInterval[]) {
  const sorted = [...intervals]
    .filter((interval) => interval.start < interval.end)
    .sort((left, right) => left.start.getTime() - right.start.getTime());

  return sorted.reduce<AvailabilityInterval[]>((merged, interval) => {
    const previous = merged.at(-1);

    if (!previous || interval.start > previous.end) {
      merged.push({ ...interval });
      return merged;
    }

    if (interval.end > previous.end) {
      previous.end = interval.end;
    }

    return merged;
  }, []);
}

@Injectable()
export class AvailabilityService {
  calculateFreeIntervals(
    availability: AvailabilityInterval[],
    reservations: AvailabilityReservation[],
  ): AvailabilityInterval[] {
    const windows = mergeIntervals(availability);
    const blockingReservations = reservations
      .filter((reservation) => blockingStatuses.has(reservation.status))
      .filter((reservation) => reservation.start < reservation.end)
      .sort((left, right) => left.start.getTime() - right.start.getTime());

    return windows.flatMap((window) => {
      const freeIntervals: AvailabilityInterval[] = [];
      let cursor = window.start;

      for (const reservation of blockingReservations) {
        if (reservation.end <= cursor) {
          continue;
        }

        if (reservation.start >= window.end) {
          break;
        }

        if (overlaps(window, reservation) && reservation.start > cursor) {
          freeIntervals.push({
            start: cursor,
            end: reservation.start < window.end ? reservation.start : window.end,
          });
        }

        if (reservation.end > cursor) {
          cursor = reservation.end > window.end ? window.end : reservation.end;
        }

        if (cursor >= window.end) {
          break;
        }
      }

      if (cursor < window.end) {
        freeIntervals.push({ start: cursor, end: window.end });
      }

      return freeIntervals;
    });
  }
}
