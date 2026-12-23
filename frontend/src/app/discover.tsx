'use client';
import { useState, useEffect } from 'react';
import { apiFetch } from '../lib/api';
import {
  toIso,
  allowedShift,
  misplacedPin,
  indiaTime,
  shiftDate,
  durations,
  type Slot,
} from '../lib/booking';
import { AreaMap, type Point } from './area-map';
import s from './tools.module.css';

type Listing = {
  city: string;
  area: Point;
  vehicleFit: string;
  hourlyRateMinor: number;
  id: string;
  name: string;
};
type Criteria = {
  date: string;
  time: string;
  length: number;
  size: string;
  flex: number;
  earlierOnly: boolean;
};
export const allTimes: Criteria = {
  date: '',
  time: '09:00',
  length: 20,
  size: '',
  flex: 5,
  earlierOnly: false,
};
export type Match = {
  criteria: Criteria;
  ids: string[];
  alternatives: Record<string, string>;
};
const sizes = ['Bike', 'Compact', 'Sedan', 'SUV'];
const money = (v: number) => '₹' + (v / 100).toFixed(2);
export function Flexibility({
  value,
  change,
}: {
  value: Criteria;
  change: (c: Criteria) => void;
}) {
  return (
    <div className={s.grid}>
      <label>
        Arrival flexibility
        <select
          value={value.flex}
          onChange={(e) => change({ ...value, flex: Number(e.target.value) })}
        >
          {Array.from({ length: 11 }, (_, i) => (
            <option key={i} value={i}>
              {i === 0 ? 'Fixed' : 'Up to ' + i + ' min'}
            </option>
          ))}
        </select>
      </label>
      {value.flex > 0 && (
        <label>
          Suggest starts
          <select
            value={value.earlierOnly ? 'earlier' : 'both'}
            onChange={(e) =>
              change({ ...value, earlierOnly: e.target.value === 'earlier' })
            }
          >
            <option value="both">Earlier or later</option>
            <option value="earlier">Earlier only</option>
          </select>
        </label>
      )}
    </div>
  );
}

export function Filters({
  value,
  change,
}: {
  value: Criteria;
  change: (c: Criteria) => void;
}) {
  return (
    <div className={s.soft}>
      <div className={s.title}>
        <strong>When do you need parking?</strong>
        <button type="button" onClick={() => change(allTimes)}>
          Clear time &amp; size
        </button>
      </div>
      <div className={s.grid}>
        <label>
          Date · optional
          <input
            type="date"
            value={value.date}
            onFocus={(e) => {
              e.currentTarget.min = indiaTime(Date.now()).slice(0, 10);
            }}
            onChange={(e) => change({ ...value, date: e.target.value })}
          />
        </label>
        <label>
          Arrival · IST
          <input
            type="time"
            required
            value={value.time}
            onChange={(e) => change({ ...value, time: e.target.value })}
          />
        </label>
        <label>
          Stay
          <select
            value={value.length}
            onChange={(e) => change({ ...value, length: +e.target.value })}
          >
            {durations.map((n) => (
              <option key={n} value={n}>
                {n} min
              </option>
            ))}
          </select>
        </label>
        <label>
          Vehicle
          <select
            value={value.size}
            onChange={(e) => change({ ...value, size: e.target.value })}
          >
            <option value="">All vehicles</option>
            {sizes.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
      </div>
      <Flexibility value={value} change={change} />
      <small>
        Choose a date to check availability. Selecting a vehicle excludes
        listings with unknown capacity. Size is host-declared.
      </small>
    </div>
  );
}
export async function findMatches(spaces: Listing[], criteria: Criteria) {
  const { date, time, size, length } = criteria;
  const allowed = spaces.filter(
    (b) => !size || sizes.indexOf(b.vehicleFit) >= sizes.indexOf(size),
  );
  const ids: string[] = [],
    alternatives: Record<string, string> = {};
  if (!date) return { criteria, ids: allowed.map((b) => b.id), alternatives };
  const target = Date.parse(toIso(date, time)),
    earliest = Math.ceil((Date.now() + 1) / 60000) * 60000;
  const query = new URLSearchParams({
    from: toIso(date, '00:00'),
    to: toIso(shiftDate(date, 1), '00:00'),
  });
  for (let i = 0; i < allowed.length; i += 4)
    await Promise.all(
      allowed.slice(i, i + 4).map(async (b) => {
        const { intervals } = await apiFetch<{ intervals: Slot[] }>(
          '/spaces/' + b.id + '/availability?' + query,
        );
        let best = Infinity;
        for (const slot of intervals) {
          const lo = Math.max(
              earliest,
              Math.ceil(Date.parse(slot.start) / 60000) * 60000,
            ),
            hi =
              Math.floor(Date.parse(slot.end) / 60000) * 60000 - length * 60000;
          if (hi < lo) continue;
          const start = Math.max(lo, Math.min(hi, target));
          if (
            allowedShift(
              (start - target) / 60000,
              criteria.flex,
              criteria.earlierOnly,
            ) &&
            Math.abs(start - target) < Math.abs(best - target)
          )
            best = start;
        }
        if (best === target) ids.push(b.id);
        else if (Number.isFinite(best))
          alternatives[b.id] = indiaTime(best).slice(11, 16);
      }),
    );
  return { criteria, ids, alternatives };
}
export function MapResults({
  spaces,
  choose,
  reference,
  setReference,
}: {
  spaces: Listing[];
  choose: (id: string) => void;
  reference: Point | null;
  setReference: (p: Point | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const pins = spaces.flatMap((b, i) =>
    misplacedPin(b.city, b.area)
      ? []
      : [
          {
            ...b.area,
            id: b.id,
            label: i + 1 + ' · ' + money(b.hourlyRateMinor) + '/hr',
          },
        ],
  );
  return (
    <div className={s.soft}>
      <div className={s.title}>
        <strong>
          {spaces.length} {spaces.length === 1 ? 'space' : 'spaces'} ·
          approximate locations
        </strong>
        <button type="button" onClick={() => setOpen(!open)}>
          {open ? 'Hide map' : 'Show map'}
        </button>
      </div>
      {pins.length < spaces.length && (
        <small role="status">
          Hidden pins · {spaces.length - pins.length}. The coordinates don’t
          match the listed city. Distance is unavailable for these spaces.
        </small>
      )}
      {open && (
        <>
          <small>
            {pins.length
              ? 'Tap a marker for availability or tap the map to set your destination and sort by approximate straight-line distance.'
              : 'City overview only. No usable pins for these results.'}{' '}
            Tiles from OpenStreetMap. Exact entrances are private.
          </small>
          <AreaMap
            pins={[
              ...pins,
              ...(reference
                ? [{ ...reference, id: 'dest', label: 'Destination' }]
                : []),
            ]}
            onSelect={(id) => {
              if (id !== 'dest') choose(id);
            }}
            onPick={
              pins.length
                ? (p) => setReference({ lat: p.lat, lng: p.lng })
                : undefined
            }
          />
          {reference && (
            <button type="button" onClick={() => setReference(null)}>
              Clear destination
            </button>
          )}
        </>
      )}
    </div>
  );
}
export function km(a: Point, b: Point) {
  return (
    111.2 *
    Math.hypot(
      a.lat - b.lat,
      (a.lng - b.lng) * Math.cos(((a.lat + b.lat) * Math.PI) / 360),
    )
  );
}
type Price = {
  list: number;
  discount: number;
  priceMinor: number;
  refundPercent: number | null;
};
export function Quote({
  token,
  spaceId,
  startAt,
  endAt,
  reserve,
  busy,
}: {
  token: string;
  spaceId: string;
  startAt: string;
  endAt: string;
  reserve: (minor: number) => void;
  busy: boolean;
}) {
  const [price, setPrice] = useState<Price>(),
    [fail, setFail] = useState(''),
    [retry, bump] = useState(0);
  useEffect(() => {
    let active = true;
    const id = setTimeout(() => {
      apiFetch<Price>(
        '/reservations/quote',
        { method: 'POST', body: JSON.stringify({ spaceId, startAt, endAt }) },
        token,
      )
        .then((p) => {
          if (active) {
            setPrice(p);
            setFail('');
          }
        })
        .catch((e) => {
          if (active) setFail(e.message);
        });
    }, 200);
    return () => {
      active = false;
      clearTimeout(id);
    };
  }, [token, spaceId, startAt, endAt, retry]);
  return (
    <div className={s.quote}>
      {fail ? (
        <span role="alert">{fail}</span>
      ) : price ? (
        <div role="status">
          List {money(price.list)} · discount {money(price.discount)}
          <b>Due now {money(price.priceMinor)}</b>
          {price.refundPercent === null
            ? 'Cancellation closed for this start.'
            : 'If cancelled now, ' +
              price.refundPercent +
              '% refund (' +
              money(
                Math.floor((price.priceMinor * price.refundPercent) / 100),
              ) +
              ').'}{' '}
        </div>
      ) : (
        <p role="status">Checking offers…</p>
      )}
      <button
        type="button"
        onClick={() => {
          setPrice(undefined);
          setFail('');
          bump((i) => i + 1);
        }}
      >
        Refresh quote
      </button>
      <button
        type="button"
        className={s.book}
        disabled={!price || !!fail || busy}
        onClick={() => {
          if (price) reserve(price.priceMinor);
        }}
      >
        {busy ? 'Preparing hold…' : 'Reserve this space'}
      </button>
    </div>
  );
}
export function Terms({ start }: { start: string }) {
  return (
    <div className={s.quote}>
      Cancel by{' '}
      {new Date(Date.parse(start) - 3600000).toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
        dateStyle: 'medium',
        timeStyle: 'short',
      })}{' '}
      IST.
      <details>
        <summary>Refunds &amp; gate checks</summary>Refund on the amount paid by
        hours of notice · 4+ hours 100%, 3+ hours 75%, 2+ hours 50%, 1+ hour
        25%. Under one hour, no ordinary cancellation. Meet your host for entry
        and departure. Show your booking, matching registration and one-time
        code in person.
      </details>
    </div>
  );
}
