'use client';
import { useState, useEffect } from 'react';
import { apiFetch } from '../lib/api';
import { misplacedPin, replacesHours, tightHandovers } from '../lib/booking';
import { AreaMap } from './area-map';
import s from './tools.module.css';

const days = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];
const windowFor = (weekday: number) => ({
  weekday,
  startLocal: '09:00',
  endLocal: '17:00',
});
export const emptyCalendar = {
  windows: [windowFor(1)],
  closed: [] as string[],
  partial: [] as { date: string; start: string; end: string }[],
  paused: false,
  vehicleFit: 'Ask host',
  bufferMinutes: 0,
  photo: '',
  publicArea: '',
};
type Calendar = typeof emptyCalendar & { version?: number };
const money = (n: number) => '₹' + (n / 100).toFixed(2);
export function Earnings({ rate }: { rate?: string }) {
  const [amount, setAmount] = useState('60'),
    [duration, setDuration] = useState(60),
    [hours, setHours] = useState('2'),
    [daysOpen, setDaysOpen] = useState('20');
  const hourly = Math.max(0, Math.round(Number(rate ?? amount) * 100));
  const visits = Math.min(
    Math.floor(1440 / duration),
    Math.max(0, Math.floor(Number(hours))),
  );
  const price = Math.ceil((hourly * duration) / 60);
  const gross = price * visits,
    fee = Math.floor(price * 0.05) * visits;
  const net = gross - fee;
  return (
    <div className={s.soft}>
      <h3>What could you earn?</h3>
      <div className={s.grid}>
        {rate === undefined && (
          <label>
            Hourly rate (₹)
            <input
              type="number"
              min="0"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </label>
        )}
        <label>
          Minutes per stay
          <select
            value={duration}
            onChange={(e) => setDuration(+e.target.value)}
          >
            {[10, 20, 30, 60, 120].map((n) => (
              <option key={n} value={n}>
                {n} min
              </option>
            ))}
          </select>
        </label>
        <label>
          Stays per day
          <input
            type="number"
            min="0"
            max={Math.floor(1440 / duration)}
            value={hours}
            onChange={(e) => setHours(e.target.value)}
          />
        </label>
        <label>
          Days per month
          <input
            type="number"
            min="0"
            max="31"
            value={daysOpen}
            onChange={(e) => setDaysOpen(e.target.value)}
          />
        </label>
      </div>
      <div className={s.row}>
        <strong className={s.money}>{money(net)} / day</strong>
        <span>·</span>
        <strong>
          {money(net * Math.min(31, Math.max(0, +daysOpen)))} / month
        </strong>
      </div>
      <small>
        {money(gross)} gross per day less {money(fee)} estimated fee at 5%.
        Illustrative earnings before refunds, based on {visits} stays per day.
        Check that handover gaps fit your hours. Sandbox only.
      </small>
    </div>
  );
}
async function shrink(file: File) {
  if (
    file.size > 8000000 ||
    !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)
  )
    throw Error('Choose a JPG, PNG or WebP under 8 MB.');
  const image = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    for (const size of [720, 540, 360, 240]) {
      const scale = Math.min(1, size / Math.max(image.width, image.height));
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      canvas
        .getContext('2d')!
        .drawImage(image, 0, 0, canvas.width, canvas.height);
      const result = canvas.toDataURL('image/jpeg', 0.72);
      if (result.length < 85000) return result;
    }
    throw Error('Choose a smaller image.');
  } finally {
    image.close();
  }
}
export function CalendarEditor({
  value: v,
  change,
  editing = false,
}: {
  value: Calendar;
  change: (v: Calendar) => void;
  editing?: boolean;
}) {
  const [day, setDay] = useState(''),
    [from, setFrom] = useState('11:00'),
    [to, setTo] = useState('12:00'),
    [error, setError] = useState('');
  function patch(data: Partial<Calendar>) {
    change({ ...v, ...data });
  }
  const rows = v.windows;
  return (
    <div className={s.box}>
      <div className={s.grid}>
        <label>
          Public neighbourhood
          <input
            value={v.publicArea}
            maxLength={55}
            placeholder="Area only, no street number"
            onChange={(e) => patch({ publicArea: e.target.value })}
          />
        </label>
        <label>
          Largest vehicle that fits
          <select
            value={v.vehicleFit}
            onChange={(e) => patch({ vehicleFit: e.target.value })}
          >
            {['Ask host', 'Bike', 'Compact', 'Sedan', 'SUV'].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label>
          Time between cars
          <select
            value={v.bufferMinutes}
            onChange={(e) => patch({ bufferMinutes: +e.target.value })}
          >
            {[0, 5, 10, 15, 20, 30, 60].map((t) => (
              <option key={t} value={t}>
                {t} min
              </option>
            ))}
          </select>
        </label>
      </div>
      <label>
        Public bay photo · optional
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            setError('');
            try {
              patch({ photo: await shrink(file) });
            } catch {
              setError('Choose a readable JPG, PNG or WebP up to 8 MB.');
            }
          }}
        />
      </label>
      <small>
        Use a photo of the bay only. Avoid faces, plates, house numbers and
        access codes. The browser resizes it and removes location metadata.
      </small>
      {error && <div className={s.error}>{error}</div>}
      {v.photo && (
        <>
          <div
            role="img"
            aria-label="Public bay preview"
            className={s.photo}
            style={{ backgroundImage: 'url(' + v.photo + ')' }}
          />
          <button type="button" onClick={() => patch({ photo: '' })}>
            Remove photo
          </button>
        </>
      )}
      <div className={s.title}>
        <strong>Weekly hours · IST</strong>
        <small>
          Arrange both handovers. You can assign a trusted attendant with a
          separate Host account to each confirmed booking.
        </small>
        <button
          type="button"
          onClick={() => {
            if (
              replacesHours(rows) &&
              !window.confirm(
                'Replace all shifts with the first hours on Monday through Friday? This removes other shifts and weekend hours.',
              )
            )
              return;
            patch({
              windows: [1, 2, 3, 4, 5].map((weekday) => ({
                ...(rows[0] ?? windowFor(1)),
                weekday,
              })),
            });
          }}
        >
          Use first hours Mon–Fri
        </button>
      </div>
      {rows.map((w, i) => {
        const update = (data: Partial<typeof w>) =>
          patch({
            windows: rows.map((r, j) => (j === i ? { ...w, ...data } : r)),
          });
        return (
          <div className={s.row} key={i}>
            <label>
              Weekday
              <select
                value={w.weekday}
                onChange={(e) => update({ weekday: +e.target.value })}
              >
                {days.map((d, k) => (
                  <option key={d} value={k + 1}>
                    {d}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Available from
              <input
                type="time"
                step={60}
                required
                value={w.startLocal}
                onChange={(e) => update({ startLocal: e.target.value })}
              />
            </label>
            <label>
              Available until
              <input
                type="time"
                step={60}
                required
                value={w.endLocal}
                onChange={(e) => update({ endLocal: e.target.value })}
              />
            </label>
            {rows.length > 1 && (
              <button
                type="button"
                aria-label={'Remove shift ' + (i + 1)}
                onClick={() =>
                  patch({ windows: rows.filter((_, k) => k !== i) })
                }
              >
                Remove
              </button>
            )}
          </div>
        );
      })}
      <div className={s.row}>
        <button
          type="button"
          disabled={rows.length >= 50}
          onClick={() =>
            patch({
              windows: rows.concat(
                windowFor(((rows.at(-1)?.weekday ?? 0) % 7) + 1),
              ),
            })
          }
        >
          + Add shift
        </button>
      </div>
      <div className={s.row}>
        <label>
          One-off closure · IST
          <input
            type="date"
            value={day}
            onFocus={(e) => {
              e.currentTarget.min = new Date(Date.now() + 19800000)
                .toISOString()
                .slice(0, 10);
            }}
            onChange={(e) => setDay(e.target.value)}
          />
        </label>
        <button
          type="button"
          disabled={!day}
          onClick={() => {
            patch({ closed: [...new Set([...v.closed, day])].sort() });
            setDay('');
          }}
        >
          Block day
        </button>
      </div>
      <div className={s.row}>
        <label>
          Block from
          <input
            type="time"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </label>
        <label>
          Until
          <input
            type="time"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </label>
        <button
          type="button"
          disabled={
            !day ||
            !from ||
            !to ||
            from >= to ||
            v.closed.includes(day) ||
            v.partial.some(
              (c) => c.date === day && c.start === from && c.end === to,
            )
          }
          onClick={() => {
            patch({
              partial: [...v.partial, { date: day, start: from, end: to }],
            });
            setDay('');
          }}
        >
          Block hours
        </button>
        {from >= to && <small>End must follow start on the same day.</small>}
      </div>
      <div className={s.row}>
        {v.partial.map((c, i) => (
          <button
            type="button"
            key={i}
            onClick={() =>
              patch({ partial: v.partial.filter((_, j) => i !== j) })
            }
          >
            {c.date} · {c.start}–{c.end} · Remove ×
          </button>
        ))}
        {v.closed.map((d) => (
          <button
            type="button"
            key={d}
            onClick={() => patch({ closed: v.closed.filter((x) => x !== d) })}
          >
            {d} · Reopen ×
          </button>
        ))}
      </div>
      {editing && (
        <label>
          New bookings
          <select
            value={v.paused ? 'paused' : 'open'}
            onChange={(e) => patch({ paused: e.target.value === 'paused' })}
          >
            <option value="open">Accept bookings</option>
            <option value="paused">Pause listing</option>
          </select>
        </label>
      )}
    </div>
  );
}
export function Commitments({
  calendar,
  stays,
}: {
  calendar: Calendar;
  stays: { start: string; end: string }[];
}) {
  const tight = tightHandovers(stays, calendar.bufferMinutes);
  const conflicts = stays.filter((s) => {
    const local = (iso: string) =>
      new Date(Date.parse(iso) + 19800000).toISOString();
    const start = local(s.start),
      end = local(s.end),
      date = start.slice(0, 10),
      weekday = new Date(start).getUTCDay() || 7;
    return (
      calendar.paused ||
      calendar.closed.includes(date) ||
      calendar.partial.some(
        (c) =>
          c.date === date &&
          c.start < end.slice(11, 16) &&
          c.end > start.slice(11, 16),
      ) ||
      !calendar.windows.some(
        (w) =>
          w.weekday === weekday &&
          w.startLocal <= start.slice(11, 16) &&
          w.endLocal >= end.slice(11, 16),
      )
    );
  });
  if (!stays.length) return null;
  return (
    <div
      role="status"
      className={conflicts.length || tight.length ? s.error : s.soft}
    >
      {tight.map((t) => (
        <p key={t.start}>
          <strong>Handover conflict</strong> · {t.minutes} min before{' '}
          {new Date(t.start).toLocaleString('en-IN', {
            dateStyle: 'medium',
            timeStyle: 'short',
            timeZone: 'Asia/Kolkata',
          })}{' '}
          IST. Your proposed gap is {calendar.bufferMinutes} min. Review both
          bookings before saving.
        </p>
      ))}
      <strong>{conflicts.length} existing stays outside proposed hours</strong>
      {conflicts.map((c, i) => (
        <div key={i}>
          {new Date(c.start).toLocaleString('en-IN', {
            timeZone: 'Asia/Kolkata',
            dateStyle: 'medium',
            timeStyle: 'short',
          })}{' '}
          –{' '}
          {new Date(c.end).toLocaleTimeString('en-IN', {
            timeZone: 'Asia/Kolkata',
            timeStyle: 'short',
          })}{' '}
          IST
        </div>
      ))}
      <br />
      Saving won’t cancel a booking. Reload before editing to see recent holds.
    </div>
  );
}
type Bay = {
  city: string;
  latitude: number;
  longitude: number;
  id: string;
  name: string;
  paused: boolean;
  status: string;
};
function CorrectPin({
  bay,
  token,
  refresh,
}: {
  bay: Bay;
  token: string;
  refresh: () => void;
}) {
  const invalid = misplacedPin(bay.city, {
    lat: bay.latitude,
    lng: bay.longitude,
  });
  const [lat, a] = useState(invalid ? '' : String(bay.latitude)),
    [lng, b] = useState(invalid ? '' : String(bay.longitude)),
    [saving, busy] = useState(false),
    [notice, tell] = useState('');
  async function update() {
    if (
      !window.confirm(
        'Update this entrance for all confirmed drivers? Keep the same parking space.',
      )
    )
      return;
    busy(true);
    try {
      await apiFetch(
        '/spaces/' + bay.id,
        {
          method: 'PATCH',
          body: JSON.stringify({ latitude: +lat, longitude: +lng }),
        },
        token,
      );
      tell('Entrance saved.');
      refresh();
    } catch (err) {
      tell((err as Error).message);
    } finally {
      busy(false);
    }
  }
  return (
    <>
      <details>
        <summary>
          {invalid
            ? 'Pin outside city · correct entrance'
            : 'Check or correct entrance'}
        </summary>
        <PinPicker
          lat={lat}
          lng={lng}
          pick={(y, x) => {
            a(y);
            b(x);
          }}
        />
        <div className={s.row}>
          <label>
            Latitude
            <input
              type="number"
              step="any"
              value={lat}
              onChange={(e) => a(e.target.value)}
            />
          </label>
          <label>
            Longitude
            <input
              type="number"
              step="any"
              value={lng}
              onChange={(e) => b(e.target.value)}
            />
          </label>
        </div>
        <button
          disabled={
            saving ||
            !lat ||
            !lng ||
            Math.abs(+lat) > 90 ||
            Math.abs(+lng) > 180 ||
            misplacedPin(bay.city, { lat: +lat, lng: +lng })
          }
          onClick={update}
        >
          Save entrance
        </button>
      </details>
      {notice && <p role="status">{notice}</p>}
    </>
  );
}
function BayTools({
  bay,
  token,
  refresh,
}: {
  bay: Bay;
  token: string;
  refresh: () => void;
}) {
  const [stays, setStays] = useState<{ start: string; end: string }[]>([]);
  const [calendar, setCalendar] = useState<Calendar>(),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [count, setCount] = useState(0);
  async function load() {
    setBusy(true);
    setError('');
    try {
      const { upcoming, commitments, ...data } = await apiFetch<
        Calendar & {
          upcoming: number;
          commitments: { start: string; end: string }[];
        }
      >('/spaces/' + bay.id + '/calendar', {}, token);
      setStays(commitments ?? []);
      setCount(upcoming);
      setCalendar({
        ...data,
        partial: data.partial ?? [],
        photo: data.photo || '',
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    setBusy(true);
    setError('');
    try {
      await apiFetch(
        '/spaces/' + bay.id + '/availability',
        { method: 'PUT', body: JSON.stringify(calendar) },
        token,
      );
      if (bay.status === 'DRAFT')
        await apiFetch(
          '/spaces/' + bay.id + '/publish',
          { method: 'POST' },
          token,
        );
      setCalendar(undefined);
      refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={s.item}>
      <div className={s.title}>
        <strong>
          {bay.name} · {bay.paused ? 'Paused' : bay.status}
        </strong>
        <button
          type="button"
          disabled={busy}
          onClick={() => (calendar ? setCalendar(undefined) : void load())}
        >
          {calendar ? 'Discard edits' : 'Manage calendar'}
        </button>
      </div>
      <CorrectPin bay={bay} token={token} refresh={refresh} />
      {calendar && (
        <>
          <p>
            {count} current or upcoming bookings and holds. Changes affect new
            reservations only. Honour existing bookings even on blocked dates.
          </p>
          <CalendarEditor editing value={calendar} change={setCalendar} />
          <Commitments calendar={calendar} stays={stays} />
          <button
            type="button"
            className={s.primary}
            disabled={busy}
            onClick={save}
          >
            {bay.status === 'DRAFT' ? 'Save & publish' : 'Save calendar'}
          </button>
        </>
      )}
      {error && (
        <div role="alert" className={s.error}>
          {error}
        </div>
      )}
    </div>
  );
}
export function Bays({
  token,
  onSaved,
}: {
  token: string;
  onSaved: () => void;
}) {
  const [bays, setBays] = useState<Bay[]>([]),
    [reload, bump] = useState(0),
    [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    apiFetch<Bay[]>('/spaces/mine', {}, token)
      .then((rows) => {
        if (current) setBays(rows);
      })
      .catch(() => {
        if (current) setError('Could not load your spaces.');
      });
    return () => {
      current = false;
    };
  }, [token, reload]);
  return (
    <div className={s.box}>
      <h3>Your spaces</h3>
      {error ||
        (!bays.length
          ? 'Published spaces and drafts will appear here.'
          : 'Edit hours, block a date, update photos or pause new bookings.')}
      {bays.map((b) => (
        <BayTools
          key={b.id}
          bay={b}
          token={token}
          refresh={() => {
            bump((r) => r + 1);
            onSaved();
          }}
        />
      ))}
    </div>
  );
}
export function PinPicker({
  lat,
  lng,
  pick,
}: {
  lat: string;
  lng: string;
  pick: (lat: string, lng: string) => void;
}) {
  return (
    <div className={s.box}>
      <strong>Private entrance pin</strong>
      <small>
        Zoom and tap the map or enter coordinates. Public search shows a rounded
        area. Only a confirmed driver sees the precise entrance and private
        notes during booking access.
      </small>
      <AreaMap
        pins={
          lat && lng && Math.abs(+lat) <= 90 && Math.abs(+lng) <= 180
            ? [{ lat: +lat, lng: +lng, label: 'Entrance', id: 'point' }]
            : []
        }
        onPick={(p) => pick(p.lat.toFixed(6), p.lng.toFixed(6))}
      />
    </div>
  );
}
