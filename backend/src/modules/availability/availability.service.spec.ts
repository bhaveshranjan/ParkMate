import { AvailabilityService } from './availability.service.js';

const interval = (start: string, end: string) => ({
  start: new Date(`2026-11-29T${start}:00Z`),
  end: new Date(`2026-11-29T${end}:00Z`),
});

describe('AvailabilityService', () => {
  it('returns every remaining gap, including short gaps', () => {
    const service = new AvailabilityService();

    const free = service.calculateFreeIntervals(
      [interval('09:00', '17:00')],
      [
        { ...interval('10:00', '10:20'), status: 'CONFIRMED' as const },
        { ...interval('12:00', '14:00'), status: 'ACTIVE' as const },
        { ...interval('15:00', '15:10'), status: 'CONFIRMED' as const },
      ],
    );

    expect(free).toEqual([
      interval('09:00', '10:00'),
      interval('10:20', '12:00'),
      interval('14:00', '15:00'),
      interval('15:10', '17:00'),
    ]);
  });

  it('does not block time for cancelled or expired reservations', () => {
    const service = new AvailabilityService();

    const free = service.calculateFreeIntervals(
      [interval('09:00', '10:00')],
      [
        { ...interval('09:10', '09:20'), status: 'CANCELLED' as const },
        { ...interval('09:30', '09:40'), status: 'EXPIRED' as const },
      ],
    );

    expect(free).toEqual([interval('09:00', '10:00')]);
  });

  it('handles overlapping reservations without losing the remaining tail', () => {
    const service = new AvailabilityService();

    const free = service.calculateFreeIntervals(
      [interval('09:00', '17:00')],
      [
        { ...interval('10:00', '12:00'), status: 'CONFIRMED' as const },
        { ...interval('11:00', '14:00'), status: 'HOLD' as const },
      ],
    );

    expect(free).toEqual([
      interval('09:00', '10:00'),
      interval('14:00', '17:00'),
    ]);
  });
});
