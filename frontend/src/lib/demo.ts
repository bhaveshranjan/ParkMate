// Fictional examples only. No booking IDs, street addresses or contact details.
export const locations = ['Bengaluru', 'Mumbai', 'Delhi'];
export const sizes = ['Bike', 'Compact', 'Sedan', 'SUV'];
export const weekdays = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];
function bay(
  city: number,
  name: string,
  area: string,
  type: string,
  fit: number,
  rate: number,
  from: number,
  to: number,
  gap: number,
  lat: number,
  lng: number,
  near: string,
  metres: number,
  access: string,
  closed: number[] = [],
) {
  return {
    city: locations[city],
    name,
    area,
    type,
    fit,
    rate,
    from: from * 60,
    to: to * 60,
    gap,
    lat,
    lng,
    near,
    metres,
    access,
    closed,
  };
}
export const catalogue = [
  bay(
    0,
    'Fern Court',
    'Indiranagar',
    'Apartment',
    3,
    60,
    7,
    21,
    5,
    12.979,
    77.639,
    'Metro',
    260,
    'Covered • lift lobby • 2.1 m clearance',
  ),
  bay(
    0,
    'Canopy Works',
    'Indiranagar',
    'Office',
    3,
    70,
    8,
    19,
    10,
    12.976,
    77.643,
    'Metro',
    420,
    'Guard desk • wide ramp • 2.3 m clearance',
    [6],
  ),
  bay(
    0,
    'Mango Lane',
    'Indiranagar',
    'Driveway',
    2,
    45,
    6,
    20,
    5,
    12.981,
    77.64,
    'Metro',
    350,
    'Open air • level entry • no overnight stays',
  ),
  bay(
    0,
    'Silk Yard',
    'Koramangala',
    'Office',
    3,
    65,
    8,
    22,
    10,
    12.935,
    77.618,
    'Market',
    300,
    'Basement • attendant • 2.2 m clearance',
    [5, 6],
  ),
  bay(
    0,
    'Lake Arcade',
    'Whitefield',
    'Garage',
    2,
    50,
    7,
    22,
    5,
    12.986,
    77.748,
    'Tech park',
    550,
    'Covered • narrow turn • 2.0 m clearance',
  ),
  bay(
    0,
    'Ashoka Mews',
    'Jayanagar',
    'Driveway',
    1,
    36,
    9,
    18,
    0,
    12.93,
    77.584,
    'Shopping complex',
    160,
    'Shaded • compact vehicles • manual gate',
  ),
  bay(
    1,
    'Cedar Steps',
    'Bandra West',
    'Apartment',
    3,
    90,
    7,
    23,
    5,
    19.06,
    72.833,
    'Station',
    440,
    'Stilt parking • desk check • 2.2 m clearance',
  ),
  bay(
    1,
    'Palm Studio',
    'Bandra West',
    'Office',
    3,
    110,
    8,
    20,
    10,
    19.056,
    72.834,
    'Station',
    580,
    'Visitor ramp • security desk • covered',
    [6],
  ),
  bay(
    1,
    'Harbour Row',
    'Powai',
    'Garage',
    2,
    80,
    6,
    22,
    5,
    19.117,
    72.909,
    'Lake promenade',
    320,
    'Lift nearby • basement • 2 m clearance',
  ),
  bay(
    2,
    'Saffron House',
    'Hauz Khas',
    'Driveway',
    3,
    75,
    7,
    21,
    5,
    28.546,
    77.206,
    'Metro',
    230,
    'Level driveway • sliding gate • open air',
  ),
  bay(
    2,
    'Neem Square',
    'Hauz Khas',
    'Office',
    3,
    85,
    8,
    20,
    10,
    28.542,
    77.209,
    'Metro',
    390,
    'Guard desk • 2.4 m clearance',
    [6],
  ),
  bay(
    2,
    'Central Arch',
    'Connaught Place',
    'Garage',
    2,
    95,
    8,
    22,
    5,
    28.632,
    77.219,
    'Metro',
    180,
    'Covered • spiral ramp • 2 m clearance',
  ),
];
export type Bay = (typeof catalogue)[number];
export const clock = (m: number) =>
  [Math.floor(m / 60), m % 60].map((x) => String(x).padStart(2, '0')).join(':');
export const cost = (b: Bay, duration: number) =>
  Math.ceil((b.rate * 100 * duration) / 60);
export type Settings = {
  paused: boolean;
  gap: number;
  day: number;
  start: number;
  end: number;
};
export function fits(
  b: Bay,
  day: number,
  start: number,
  length: number,
  settings?: Settings,
) {
  if (
    !Number.isInteger(start) ||
    length < 10 ||
    start < b.from ||
    start + length > b.to ||
    b.closed.includes(day) ||
    settings?.paused
  )
    return false;
  if (
    settings?.day === day &&
    start < settings.end &&
    start + length > settings.start
  )
    return false;
  // A previous customer parks at lunchtime. Respect the gap on both sides.
  const gap = settings?.gap ?? b.gap;
  return start + length <= 750 - gap || start >= 810 + gap;
}
export function nextOpening(
  b: Bay,
  day: number,
  start: number,
  length: number,
  settings?: Settings,
) {
  for (let d = 0; d <= 7; d++) {
    const when = (day + d) % 7;
    for (
      let m = Math.max(d ? b.from : start, b.from);
      m + length <= b.to;
      m++
    ) {
      if (fits(b, when, m, length, settings)) return { day: when, time: m };
    }
  }
  return null;
}
