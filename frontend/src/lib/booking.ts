export type Slot = { start: string; end: string };
export const durations = [10, 20, 30, 60, 120, 180];
export const pageDays = 28;
const minute = 60_000;
const day = 1440 * minute;

export const indiaTime = (ms: number) =>
  new Date(ms + 330 * minute).toISOString();
export const toIso = (date: string, time: string) =>
  new Date(`${date}T${time}:00+05:30`).toISOString();
export const shiftDate = (date: string, offset: number) =>
  indiaTime(Date.parse(toIso(date, '00:00')) + offset * day).slice(0, 10);

export function bookingDays(first: string, intervals: Slot[], now: number) {
  const midnight = Date.parse(toIso(first, '00:00'));
  return Array.from({ length: pageDays }, (_, i) => {
    const base = midnight + i * day;
    const slots: Slot[] = [];
    for (const interval of intervals) {
      // A driver must still be able to start in the future at minute precision.
      const start =
        Math.ceil(
          Math.max(base, now + 1, Date.parse(interval.start)) / minute,
        ) * minute;
      const end = Math.min(base + day, Date.parse(interval.end));
      if (end - start >= durations[0] * minute) {
        slots.push({
          start: new Date(start).toISOString(),
          end: new Date(end).toISOString(),
        });
      }
    }
    slots.sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
    return { date: shiftDate(first, i), slots };
  });
}

export function optionsFor(slots: Slot[], start: string) {
  const slot = slots.find((s) => s.start <= start && start < s.end);
  const options = slot
    ? durations.filter(
        (n) => Date.parse(start) + n * minute <= Date.parse(slot.end),
      )
    : [];
  return { slot, options };
}
