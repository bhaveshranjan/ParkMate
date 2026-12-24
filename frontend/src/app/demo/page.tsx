'use client';
import Link from 'next/link';
import { useState } from 'react';
import {
  catalogue,
  clock,
  cost,
  fits,
  locations,
  nextOpening,
  sizes,
  weekdays,
  type Bay,
  type Settings,
} from '../../lib/demo';
import { AreaMap } from '../area-map';
import s from './demo.module.css';

const price = (p: number) =>
  '₹' + (p / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const mins = (str: string) =>
  Number(str.slice(0, 2)) * 60 + Number(str.slice(3));
const choices = [10, 20, 30, 60, 120];
const initial = (b: Bay): Settings => ({
  paused: false,
  day: -1,
  start: 660,
  end: 720,
  gap: b.gap,
});
function Scene({ bay: b }: { bay: Bay }) {
  const n = catalogue.indexOf(b),
    tone = ['#f6dcab', '#bbd9dc', '#d3dfaf', '#e9c7b5'][n % 4],
    high = b.type !== 'Driveway';
  return (
    <svg
      viewBox="0 0 360 135"
      aria-hidden="true"
      width="100%"
      preserveAspectRatio="xMidYMid slice"
    >
      <path fill={tone} d="M0 0H360V135H0Z" />
      <circle cx={n % 2 ? 310 : 48} cy="33" r="21" fill="#fff6d8" />
      <path
        fill="#40594f"
        opacity=".15"
        d="M0 46H40V66H54V41H90V84H260V50H295V67H318V38H360V120H0Z"
      />
      <path fill="#8b9486" d="M0 99H360V135H0Z" />
      <path fill="#b9bbaa" d="M60 99H300L348 135H8Z" />
      {high && (
        <>
          <path fill="#fff4d9" d="M81 0H280V104H81Z" />
          <path fill="#344f48" d="M98 55H262V104H98Z" />
          {[0, 1, 2, 3, 4].map((k) => (
            <path
              key={k}
              fill={k % 2 ? '#879b8a' : '#577670'}
              d={'M' + (98 + k * 34) + ' 6h28v24h-28Z'}
            />
          ))}
          <path fill="#c7814d" d="M74 38H287V51H74Z" />
        </>
      )}
      <g stroke="#fff7d6" strokeWidth="3">
        <path d="M118 105L86 135M240 105L272 135" />
      </g>
      {[47, 308].map((x, i) => (
        <g key={x} transform={'translate(' + x + ' ' + i * 9 + ')'}>
          <path d="M0 100V46" stroke="#604a36" strokeWidth="6" />
          <circle cy="61" r="28" fill="#386850" />
          <circle cx="10" cy="46" r="20" fill="#749860" />
        </g>
      ))}
      <rect
        x="130"
        y="94"
        width="100"
        height="16"
        rx="8"
        fill="#243b36"
        opacity=".45"
      />
      <g transform={'translate(0 ' + (b.fit === 3 ? 0 : 5) + ')'}>
        <path
          fill={n % 2 ? '#da8451' : '#fff4dd'}
          d="M141 97V83L153 64Q180 59 207 64L219 83V97Z"
        />
        <path fill="#244944" d="M150 80L157 67H203L210 80Z" />
        <path stroke="#2a3936" strokeWidth="7" d="M145 99H157M203 99H215" />
        <path stroke="#d5ac67" strokeWidth="5" d="M146 87H159M201 87H214" />
        <path stroke="#354f46" strokeWidth="5" d="M166 91H194" />
      </g>
    </svg>
  );
}

type Stay = {
  bay: Bay;
  day: number;
  start: number;
  duration: number;
  fit: number;
};
export default function Demo() {
  const [city, setCity] = useState(0),
    [query, setQuery] = useState(''),
    [size, setSize] = useState(2),
    [day, setDay] = useState(0),
    [arrival, setArrival] = useState('09:00'),
    [duration, setDuration] = useState(20),
    [view, setView] = useState<'driver' | 'host'>('driver'),
    [showMap, setMap] = useState(false),
    [selected, setSelected] = useState(catalogue[0]),
    [settings, save] = useState<Record<string, Settings>>({}),
    [stay, book] = useState<Stay>(),
    [delay, setDelay] = useState(false),
    [message, notice] = useState(''),
    [sort, setSort] = useState('walk'),
    [step, setStep] = useState(0),
    [attendant, setAttendant] = useState(false);
  const b = selected,
    config = settings[b.name] ?? initial(b),
    start = arrival ? mins(arrival) : -1;
  const spaces = catalogue.filter(
    (p) =>
      p.city === locations[city] &&
      p.fit >= size &&
      (p.name + ' ' + p.area + ' ' + p.type)
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const available = (p: Bay) => fits(p, day, start, duration, settings[p.name]);
  spaces.sort(
    (a, b) =>
      Number(available(b)) - Number(available(a)) ||
      (sort === 'walk' ? a.metres - b.metres : a.rate - b.rate),
  );
  const alternatives = stay
    ? catalogue
        .filter(
          (q) =>
            q.city === stay.bay.city &&
            q !== stay.bay &&
            q.fit >= stay.fit &&
            fits(q, stay.day, stay.start, stay.duration, settings[q.name]),
        )
        .sort(
          (a, b) =>
            Number(b.area === stay.bay.area) - Number(a.area === stay.bay.area),
        )
    : [];
  function focus() {
    document.getElementById('workspace')?.scrollIntoView({ block: 'start' });
  }
  function switchView(v: 'driver' | 'host') {
    setView(v);
    notice('');
    focus();
  }
  function patch(change: Partial<Settings>) {
    save({ ...settings, [b.name]: { ...config, ...change } });
  }
  function finish(note: string) {
    notice(note);
    book(undefined);
    setDelay(false);
    setStep(0);
    setAttendant(false);
    focus();
  }
  const impacted =
    stay &&
    stay.bay === b &&
    !fits(b, stay.day, stay.start, stay.duration, config);
  return (
    <main className={s.main}>
      <nav>
        <Link href="/">↖ parkmate</Link>
        <span>Interactive demo · No account</span>
      </nav>
      <header>
        <p>12 fictional spaces &nbsp; / &nbsp; 3 cities</p>
        <h1>One bay, two perspectives.</h1>
        <div>
          Try a short stay, manage the same space or rehearse a delayed
          handover. All times are IST. No real parking, payment or messages.
          Refresh to reset.
        </div>
      </header>
      <section id="workspace">
        <div className={s.bar}>
          <div className={s.tabs}>
            {(['driver', 'host'] as const).map((v) => (
              <button
                key={v}
                aria-pressed={view === v}
                onClick={() => switchView(v)}
              >
                {v === 'driver' ? 'Driver' : 'Space owner'}
              </button>
            ))}
          </div>
          <Link href="/#find">Published listings ↗</Link>
        </div>
        {message && (
          <div role="status" className={s.panel}>
            {message}
          </div>
        )}
        {view === 'driver' && !stay && (
          <>
            <div className={s.filters}>
              <label>
                City
                <select
                  value={city}
                  onChange={(e) => {
                    setCity(+e.target.value);
                    setQuery('');
                  }}
                >
                  {locations.map((v, i) => (
                    <option key={v} value={i}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Area or space type
                <input
                  placeholder="Indiranagar, office…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </label>
              <label>
                Example day
                <select value={day} onChange={(e) => setDay(+e.target.value)}>
                  {weekdays.map((v, i) => (
                    <option key={v} value={i}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Arrive · IST
                <input
                  type="time"
                  value={arrival}
                  onChange={(e) => setArrival(e.target.value)}
                />
              </label>
              <label>
                Stay
                <select
                  value={duration}
                  onChange={(e) => setDuration(+e.target.value)}
                >
                  {choices.map((v) => (
                    <option value={v} key={v}>
                      {v} min
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Vehicle
                <select value={size} onChange={(e) => setSize(+e.target.value)}>
                  {sizes.map((v, i) => (
                    <option key={v} value={i}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className={s.bar}>
              <b aria-live="polite">
                {spaces.filter(available).length} available · {locations[city]}
              </b>
              <select
                aria-label="Sort results"
                value={sort}
                onChange={(e) => setSort(e.target.value)}
              >
                <option value="walk">Shortest walk</option>
                <option value="rate">Lowest price</option>
              </select>
              <button onClick={() => setMap(!showMap)}>
                {showMap ? 'Hide' : 'Show'} area map
              </button>
            </div>
            {showMap && spaces.length > 0 && (
              <AreaMap
                pins={spaces.map((p, i) => ({
                  id: p.name,
                  label: i + 1 + ' · ' + price(cost(p, duration)),
                  lat: p.lat,
                  lng: p.lng,
                }))}
                onSelect={(id) =>
                  document
                    .getElementById(id)
                    ?.scrollIntoView({ block: 'center' })
                }
              />
            )}
            <p className={s.hint}>
              Illustrative pins and walking distances to the named landmarks.
              Walk estimates assume 80 metres per minute. Every bay has a sample
              booking from 12:30 to 13:30.
            </p>
            {!spaces.length && (
              <div className={s.panel}>
                No matching examples.{' '}
                <button
                  onClick={() => {
                    setQuery('');
                    setSize(0);
                  }}
                >
                  Show all vehicle sizes and areas
                </button>
              </div>
            )}
            <div className={s.grid}>
              {spaces.map((p, i) => {
                const open = available(p),
                  next =
                    !open &&
                    nextOpening(
                      p,
                      day,
                      Math.max(0, start),
                      duration,
                      settings[p.name],
                    );
                return (
                  <article key={p.name} id={p.name}>
                    <Scene bay={p} />
                    <div className={s.body}>
                      <div className={s.bar}>
                        <small>
                          {i + 1} · {p.type}
                        </small>
                        <b>
                          {price(cost(p, duration))} / {duration} min
                        </b>
                      </div>
                      <h2>{p.name}</h2>
                      <p>
                        {p.area} · Up to {sizes[p.fit]}
                      </p>
                      <p>
                        {Math.ceil(p.metres / 80)} min to {p.near} · {p.metres}{' '}
                        m
                      </p>
                      <p>{p.access}</p>
                      <p>
                        {clock(p.from)}–{clock(p.to)} ·{' '}
                        {settings[p.name]?.gap ?? p.gap} min handover · ₹
                        {p.rate}/hr
                      </p>
                      {open ? (
                        <button
                          className={s.primary}
                          onClick={() => {
                            setSelected(p);
                            book({ bay: p, day, start, duration, fit: size });
                            notice('');
                            focus();
                          }}
                        >
                          Reserve demo · {arrival}–{clock(start + duration)}
                        </button>
                      ) : next ? (
                        <button
                          onClick={() => {
                            setDay(next.day);
                            setArrival(clock(next.time));
                          }}
                        >
                          Try {weekdays[next.day]} at {clock(next.time)}
                        </button>
                      ) : (
                        <strong>Unavailable this week</strong>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}
        {view === 'driver' && stay && (
          <div className={s.panel}>
            <small>
              Demo ·{' '}
              {step === 0
                ? 'Reserved'
                : step === 1
                  ? 'Checked in'
                  : 'Checked out'}
            </small>
            <h2>
              {stay.bay.name} · {stay.bay.area}
            </h2>
            <p>
              {weekdays[stay.day]} · {clock(stay.start)}–
              {clock(stay.start + stay.duration)} ·{' '}
              {price(cost(stay.bay, stay.duration))} simulated · ₹0 charged
            </p>
            {!delay && step < 2 && (
              <>
                <p>
                  Example entrance · Green gate B. Meet the{' '}
                  {attendant ? 'assigned attendant' : 'host'} and match vehicle
                  DEMO42. Show this practice {step ? 'exit' : 'entry'} code in
                  person.
                </p>
                <h2>{step ? '703 619' : '284 156'}</h2>
                <button
                  className={s.primary}
                  onClick={() => {
                    setSelected(stay.bay);
                    switchView('host');
                  }}
                >
                  Check code as {attendant ? 'attendant' : 'owner'} →
                </button>
              </>
            )}
            {!step && !delay && (
              <button onClick={() => setDelay(true)}>
                Simulate a blocked bay
              </button>
            )}
            {delay && (
              <>
                <strong role="alert">
                  Previous driver is late. Wait outside the gate.
                </strong>
                <p>
                  Choose a different example at the same time. Prices may
                  differ. Live bookings require a separate reservation and
                  review.
                </p>
                {alternatives.slice(0, 3).map((q) => (
                  <button
                    key={q.name}
                    onClick={() => {
                      setSelected(q);
                      book({ ...stay, bay: q });
                      setAttendant(false);
                      setDelay(false);
                      notice('Demo moved. No charge.');
                    }}
                  >
                    Move to {q.name} · {q.area} ·{' '}
                    {price(cost(q, stay.duration))}
                  </button>
                ))}
              </>
            )}
            {step !== 1 && (
              <button
                onClick={() =>
                  finish(
                    step
                      ? 'Demo complete. No money moved.'
                      : 'Demo cancelled. No payment taken.',
                  )
                }
              >
                {step ? 'Finish demo' : 'Cancel demo stay'}
              </button>
            )}
          </div>
        )}
        {view === 'host' && (
          <div className={s.panel}>
            <label>
              Manage example
              <select
                value={b.name}
                onChange={(e) =>
                  setSelected(catalogue.find((p) => p.name === e.target.value)!)
                }
              >
                {catalogue.map((p) => (
                  <option key={p.name} value={p.name}>
                    {p.name} · {p.area}
                  </option>
                ))}
              </select>
            </label>
            <h2>
              {b.name} · {price(cost(b, 60) - Math.floor(cost(b, 60) * 0.05))}{' '}
              net per hour
            </h2>
            <p>
              {b.type} · {clock(b.from)}–{clock(b.to)} · 5% estimated fee.
              Changes here affect only this demo.
            </p>
            <div className={s.filters}>
              <label>
                Handover gap
                <select
                  value={config.gap}
                  onChange={(e) => patch({ gap: +e.target.value })}
                >
                  {[0, 5, 10, 15, 30].map((n) => (
                    <option key={n} value={n}>
                      {n} min
                    </option>
                  ))}
                </select>
              </label>
              <label>
                One-off closure
                <select
                  value={config.day}
                  onChange={(e) => patch({ day: +e.target.value })}
                >
                  <option value={-1}>None</option>
                  {weekdays.map((w, i) => (
                    <option key={w} value={i}>
                      {w}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Block from
                <input
                  type="time"
                  value={clock(config.start)}
                  onChange={(e) => {
                    if (e.target.value && mins(e.target.value) < config.end)
                      patch({ start: mins(e.target.value) });
                  }}
                />
              </label>
              <label>
                Until
                <input
                  type="time"
                  value={clock(config.end)}
                  onChange={(e) => {
                    if (e.target.value && mins(e.target.value) > config.start)
                      patch({ end: mins(e.target.value) });
                  }}
                />
              </label>
            </div>
            <button onClick={() => patch({ paused: !config.paused })}>
              {config.paused ? 'Resume' : 'Pause'} demo listing
            </button>
            {impacted && (
              <b role="alert">
                Your change affects one existing reservation. Honour the
                original stay.
              </b>
            )}
            {stay && stay.bay === b && step < 2 && (
              <>
                <h2>
                  {weekdays[stay.day]} · {clock(stay.start)} · DEMO42
                </h2>
                {delay ? (
                  <p>
                    Bay blocked. Ask the driver to wait outside and choose a
                    backup.
                  </p>
                ) : (
                  <>
                    <button onClick={() => setAttendant(!attendant)}>
                      {attendant ? 'Revoke attendant' : 'Assign demo attendant'}
                    </button>
                    <form
                      key={step}
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (
                          new FormData(e.currentTarget).get('code') !==
                          (step ? '703619' : '284156')
                        ) {
                          notice('Code did not match. Check the driver view.');
                          return;
                        }
                        setStep(step + 1);
                        switchView('driver');
                      }}
                    >
                      <label>
                        {attendant ? 'Attendant' : 'Owner'} ·{' '}
                        {step ? 'exit' : 'entry'} code
                        <input
                          name="code"
                          placeholder="Six digits from driver"
                          required
                          inputMode="numeric"
                          maxLength={6}
                        />
                      </label>
                      <label>
                        <input type="checkbox" required />{' '}
                        {step ? 'Bay is clear' : 'Name and vehicle checked'}
                      </label>
                      <button className={s.primary}>
                        Confirm {step ? 'exit' : 'entry'}
                      </button>
                    </form>
                  </>
                )}
              </>
            )}
            <button onClick={() => switchView('driver')}>
              Return to driver
            </button>
          </div>
        )}
      </section>
      <footer>
        Fictional examples only · Changes reset on refresh ·{' '}
        <Link href="/">Return to ParkMate</Link>
      </footer>
    </main>
  );
}
