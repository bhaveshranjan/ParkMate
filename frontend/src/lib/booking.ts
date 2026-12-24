// Coarse sanity checks only. Never replace a host’s location with a city centre.
export function misplacedPin(city: string, area: { lat: number; lng: number }) {
  const { lat, lng } = area;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return true;
  if (/^(bengaluru|bangalore|banglore|bengalore|blr)$/i.test(city.trim()))
    return Math.hypot(lat - 12.97, lng - 77.59) > 1;
  const centres: [RegExp, number, number][] = [
    [/^(mumbai|bombay)$/i, 19.07, 72.88],
    [/^(new delhi|delhi)$/i, 28.61, 77.21],
    [/^(gurgaon|gurugram)$/i, 28.46, 77.03],
    [/^(chennai|madras)$/i, 13.08, 80.27],
    [/^(kolkata|calcutta)$/i, 22.57, 88.36],
  ];
  const cityCentre = centres.find(([label]) => label.test(city.trim()));
  return (
    !!cityCentre && Math.hypot(lat - cityCentre[1], lng - cityCentre[2]) > 1
  );
}

export function allowedShift(
  deltaMinutes: number,
  flex: number,
  earlierOnly: boolean,
) {
  return Math.abs(deltaMinutes) <= flex && (!earlierOnly || deltaMinutes <= 0);
}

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

/** Minute offsets within one continuous opening. The original choice wins ties. */
export function planStart(
  windowMinutes: number,
  offset: number,
  length: number,
  flex = 5,
  buffer = 0,
  earlierOnly = false,
) {
  if (
    ![windowMinutes, offset, length, flex, buffer].every(
      Number.isSafeInteger,
    ) ||
    windowMinutes > 1440 ||
    length < durations[0] ||
    flex < 0 ||
    buffer < 0 ||
    offset < 0 ||
    offset + length > windowMinutes
  )
    return null;

  const last = windowMinutes - length;
  const lost = (minutes: number) =>
    minutes < durations[0] + buffer ? minutes : buffer;
  const waste = (start: number) => lost(start) + lost(last - start);
  const initial = waste(offset);
  let best = { start: offset, shift: 0, recovered: 0 };
  if (!initial || last < durations[0]) return best;
  // Ascending order breaks equal-distance ties in favour of the earlier start.
  for (
    let start = Math.max(0, offset - flex);
    start <= Math.min(last, offset + (earlierOnly ? 0 : flex));
    start++
  ) {
    const shift = start - offset;
    const recovered = initial - waste(start);
    if (
      recovered > best.recovered ||
      (recovered === best.recovered && Math.abs(shift) < Math.abs(best.shift))
    ) {
      best = { start, shift, recovered };
    }
  }
  return best;
}

/** bookingDays has already clipped the window to the selected day and the future. */
export function slotSuggestion(
  slot: Slot | undefined,
  start: string,
  duration: number,
  buffer = 0,
  flex = 5,
  earlierOnly = false,
) {
  if (!slot) return null;
  const first = Math.ceil(Date.parse(slot.start) / minute);
  const last = Math.floor(Date.parse(slot.end) / minute);
  const choice = planStart(
    last - first,
    Date.parse(start) / minute - first,
    duration,
    flex,
    buffer,
    earlierOnly,
  );
  if (!choice?.recovered) return null;
  return {
    ...choice,
    time: indiaTime((first + choice.start) * minute).slice(11, 16),
  };
}

// ISO weekdays run from Monday (1) through Sunday (7).
export function replacesHours(shifts: ReadonlyArray<{ weekday: number }>) {
  return shifts.length > 1 || shifts.some(({ weekday }) => weekday >= 6);
}

export function nextFit(
  slots: Slot[],
  c: {
    date: string;
    time: string;
    length: number;
    flex: number;
    earlierOnly: boolean;
  },
  now: number,
) {
  const start = Date.parse(toIso(c.date, c.time));
  for (const { date, slots: free } of bookingDays(c.date, slots, now).slice(
    0,
    8,
  )) {
    const target = Date.parse(toIso(date, c.time));
    let best = Infinity;
    for (const slot of free) {
      const lo = Math.ceil(Date.parse(slot.start) / minute) * minute;
      const hi =
        Math.floor(Date.parse(slot.end) / minute) * minute - c.length * minute;
      if (hi < lo) continue;
      const x = Math.max(lo, Math.min(hi, target));
      if (
        allowedShift((x - target) / minute, c.flex, c.earlierOnly) &&
        Math.abs(x - target) < Math.abs(best - target)
      )
        best = x;
    }
    if (Number.isFinite(best))
      return {
        date,
        time: indiaTime(best).slice(11, 16),
        exact: best === start,
      };
  }
  return null;
}

type Window = { start: string; end: string };
export function tightHandovers(stays: Window[], gap: number) {
  const sorted = [...stays].sort(
    (a, b) => Date.parse(a.start) - Date.parse(b.start),
  );
  return sorted.slice(1).flatMap((stay, i) => {
    const minutes =
      (Date.parse(stay.start) - Date.parse(sorted[i].end)) / minute;
    return minutes < gap
      ? [{ start: stay.start, minutes: Math.floor(minutes) }]
      : [];
  });
}
export function backupCriteria(
  stay: Window,
  pref: { size: string; flex: number; earlierOnly: boolean },
) {
  const start = Date.parse(stay.start);
  const local = indiaTime(start);
  return {
    date: local.slice(0, 10),
    time: local.slice(11, 16),
    length: Math.round((Date.parse(stay.end) - start) / minute),
    size: pref.size,
    flex: pref.flex,
    earlierOnly: pref.earlierOnly,
  };
}
