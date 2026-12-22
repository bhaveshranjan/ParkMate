// Each fixture is a three-hour, 18-cell strip of ten-minute intervals.
export const samples = [
  {
    area: 'Indiranagar',
    city: 'Bengaluru',
    rate: 60,
    open: [
      [3, 5],
      [10, 16],
    ],
  },
  {
    area: 'Bandra West',
    city: 'Mumbai',
    rate: 90,
    open: [
      [1, 4],
      [8, 12],
      [16, 18],
    ],
  },
  {
    area: 'Hauz Khas',
    city: 'Delhi',
    rate: 75,
    open: [
      [0, 1],
      [5, 11],
      [14, 17],
    ],
  },
];

export function openings(index: number, minutes: number) {
  const cells = minutes / 10;
  return Array.from({ length: 18 }, (_, i) => i).filter(
    (i) =>
      Number.isInteger(cells) &&
      cells > 0 &&
      samples[index].open.some(([from, to]) => i >= from && i + cells <= to),
  );
}

export function timeAt(i: number) {
  return (
    String(9 + Math.floor(i / 6)).padStart(2, '0') +
    ':' +
    String((i % 6) * 10).padStart(2, '0')
  );
}
