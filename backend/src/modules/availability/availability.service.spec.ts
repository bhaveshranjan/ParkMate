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

it('matches an independent minute-by-minute oracle across 200 seeded schedules', () => {
  const service = new AvailabilityService();
  let seed = 22122026;
  const draw = (n: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 2 ** 32) * n);
  };
  const date = (n: number) => new Date(Date.UTC(2026, 11, 22, 9, n));
  for (let round = 0; round < 200; round++) {
    const free = Array<boolean>(180).fill(true);
    const statuses = ['CONFIRMED', 'HOLD', 'CANCELLED', 'EXPIRED'] as const;
    const blocks = Array.from({ length: draw(16) }, () => {
      const a = draw(220) - 20;
      const b = a + 1 + draw(60);
      const status = statuses[draw(statuses.length)];
      if (status === 'CONFIRMED' || status === 'HOLD')
        for (let i = Math.max(0, a); i < Math.min(180, b); i++) free[i] = false;
      return { start: date(a), end: date(b), status };
    });
    const gaps = service.calculateFreeIntervals(
      [{ start: date(0), end: date(180) }],
      blocks,
    );
    const expected = [];
    for (let n = 0; n < 180;) {
      if (!free[n]) {
        n++;
        continue;
      }
      const first = n;
      while (free[n]) n++;
      expected.push({ start: date(first), end: date(n) });
    }
    expect(gaps, `Schedule ${round}`).toEqual(expected);
  }
});
