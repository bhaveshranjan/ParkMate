'use client';

import Link from 'next/link';
import { useState } from 'react';
import { planStart } from '../../lib/booking';
import styles from './planner.module.css';

const clock = (offset: number) =>
  [9 + Math.floor(offset / 60), offset % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');

function Timeline({
  title,
  buffer,
  width,
  start,
  length,
}: {
  title: string;
  buffer: number;
  width: number;
  start: number;
  length: number;
}) {
  const end = start + length;
  const tail = width - end;
  const available = [start, tail].reduce(
    (total, gap) => total + (gap >= 10 + buffer ? gap - buffer : 0),
    0,
  );
  return (
    <div className={styles.line}>
      <div className={styles.lineHeading}>
        <strong>{title}</strong>
        <span>
          {clock(start)} – {clock(end)}
        </span>
      </div>
      <div className={styles.track} aria-hidden="true">
        {[start, length, tail].map((n, i) =>
          n > 0 ? (
            <div
              key={i}
              style={{ flex: n }}
              className={
                i === 1
                  ? styles.stay
                  : n >= 10 + buffer
                    ? styles.free
                    : styles.lost
              }
            >
              {n / width >= 0.14 && <span>{n}m</span>}
            </div>
          ) : null,
        )}
      </div>
      <p>
        {start} min before · {tail} min after <b>{available} min bookable</b>
      </p>
    </div>
  );
}

export default function Planner() {
  const [width, setWidth] = useState(30);
  const [length, setLength] = useState(20);
  const [arrival, setArrival] = useState(5);
  const [flex, setFlex] = useState(5);
  const [buffer, setBuffer] = useState(0);
  const [earlier, setEarlier] = useState(false);
  const result = planStart(width, arrival, length, flex, buffer, earlier);
  const delta = Math.abs(result?.shift ?? 0);
  const movement = (result?.shift ?? 0) < 0 ? 'earlier' : 'later';
  function reset() {
    setWidth(30);
    setLength(20);
    setArrival(5);
    setFlex(5);
    setBuffer(0);
    setEarlier(false);
  }
  return (
    <main className={styles.page}>
      <nav>
        <Link href="/" className={styles.brand}>
          <span aria-hidden="true">P</span>parkmate
        </Link>
        <Link href="/#find">Find a space ↗</Link>
      </nav>
      <header>
        <div className={styles.tag}>
          Flexible starts &nbsp; / &nbsp; Interactive example
        </div>
        <h1>
          Make room for <em>one more.</em>
        </h1>
        <p>
          The shortest stay is 10 minutes. See how shifting your arrival can
          turn two short gaps into time another driver can book.
        </p>
      </header>
      <div className={styles.grid}>
        <section className={styles.controls}>
          <div className={styles.title}>
            <h2>Plan a stay</h2>
            <button onClick={reset}>Reset</button>
          </div>
          <label>
            Host availability
            <select
              value={width}
              onChange={(e) => {
                const next = Number(e.target.value);
                setWidth(next);
              }}
            >
              {[30, 45, 60, 90].map((n) => (
                <option key={n} value={n}>
                  09:00 – {clock(n)} IST · {n} min
                </option>
              ))}
            </select>
          </label>
          <fieldset>
            <legend>How long will you stay?</legend>
            {[10, 20, 30, 60].map((n) => (
              <button
                key={n}
                aria-pressed={length === n}
                onClick={() => {
                  setLength(n);
                }}
              >
                {n} min
              </button>
            ))}
          </fieldset>
          <label>
            <span>
              Arrival <strong>{clock(arrival)} IST</strong>
            </span>
            <input
              type="range"
              aria-label="Arrival time"
              aria-valuetext={clock(arrival) + ' IST'}
              min={0}
              max={Math.max(arrival, width - length, 0)}
              value={arrival}
              disabled={arrival === 0 && width <= length}
              onChange={(e) => setArrival(Number(e.target.value))}
            />
          </label>
          <fieldset>
            <legend>Can you arrive earlier or later?</legend>
            {[0, 5, 10].map((n) => (
              <button
                key={n}
                aria-pressed={n === flex}
                onClick={() => setFlex(n)}
              >
                {n ? '±' + n + ' min' : 'Fixed'}
              </button>
            ))}
          </fieldset>
          <details>
            <summary>Custom flexibility &amp; handover</summary>
            <label>
              Move up to {flex} min
              <input
                type="range"
                min="0"
                max="10"
                value={flex}
                onChange={(e) => setFlex(+e.target.value)}
              />
            </label>
            <label>
              Direction
              <select
                value={earlier ? 'before' : 'both'}
                onChange={(e) => setEarlier(e.target.value === 'before')}
              >
                <option value="both">Earlier or later</option>
                <option value="before">Earlier only</option>
              </select>
            </label>
            <label>
              Time between cars
              <select
                value={buffer}
                onChange={(e) => setBuffer(+e.target.value)}
              >
                {[0, 5, 10, 15].map((n) => (
                  <option value={n} key={n}>
                    {n} min
                  </option>
                ))}
              </select>
            </label>
          </details>
        </section>
        <section className={styles.panel} aria-label="Compare arrivals">
          {!result ? (
            <div role="alert">
              <h2>That stay won’t fit</h2>
              <p>
                Arrival stays at {clock(arrival)} IST. A {length}-minute stay
                ends at {clock(arrival + length)}, after the {clock(width)}{' '}
                close. Choose a shorter stay, an earlier arrival or a longer
                opening.
              </p>
            </div>
          ) : (
            <>
              <div className={styles.legend}>
                <span>
                  <i className={styles.stay} />
                  Your stay
                </span>
                <span>
                  <i className={styles.free} />
                  Bookable
                </span>
                <span>
                  <i className={styles.lost} />
                  Too short
                </span>
              </div>
              <Timeline
                title="Your arrival"
                width={width}
                buffer={buffer}
                start={arrival}
                length={length}
              />
              <Timeline
                title={delta ? 'Suggested arrival' : 'Keep your arrival'}
                width={width}
                buffer={buffer}
                start={result.start}
                length={length}
              />
              <div className={styles.impact} role="status">
                <div>
                  {delta ? '+' + result.recovered + ' min' : 'No shift'}
                </div>
                <p>
                  {delta ? (
                    <>
                      Arrive{' '}
                      <strong>
                        {delta} min {movement}
                      </strong>{' '}
                      at {clock(result.start)} to leave {result.recovered} more
                      bookable minutes. Your stay is still {length} minutes.
                    </>
                  ) : flex === 0 ? (
                    'Your arrival is fixed. Choose a flexible time to compare alternatives.'
                  ) : (
                    'Moving within your range adds no bookable time. Keep your ' +
                    clock(arrival) +
                    ' start.'
                  )}
                </p>
              </div>
              {buffer > 0 && (
                <p>
                  Bookable minutes allow {buffer} minutes between cars and a
                  minimum stay of 10 minutes.
                </p>
              )}
            </>
          )}
        </section>
      </div>
      <footer>
        Sandbox example · No reservation or payment. The booking picker suggests
        changes up to your chosen limit. Select Fixed for no changes.
      </footer>
    </main>
  );
}
