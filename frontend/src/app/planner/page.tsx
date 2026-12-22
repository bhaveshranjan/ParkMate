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
  width,
  start,
  length,
}: {
  title: string;
  width: number;
  start: number;
  length: number;
}) {
  const end = start + length;
  const tail = width - end;
  const available = [start, tail].reduce(
    (total, gap) => total + (gap >= 10 ? gap : 0),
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
                i === 1 ? styles.stay : n >= 10 ? styles.free : styles.lost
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
  const result = planStart(width, arrival, length, flex)!;
  const delta = Math.abs(result.shift);
  const movement = result.shift < 0 ? 'earlier' : 'later';
  function reset() {
    setWidth(30);
    setLength(20);
    setArrival(5);
    setFlex(5);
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
                setArrival(Math.min(arrival, next - length));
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
            {[10, 20, 30].map((n) => (
              <button
                key={n}
                aria-pressed={length === n}
                onClick={() => {
                  setLength(n);
                  setArrival(Math.min(arrival, width - n));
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
              max={width - length}
              value={arrival}
              disabled={width === length}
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
        </section>
        <section className={styles.panel} aria-label="Compare arrivals">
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
              Under 10 min
            </span>
          </div>
          <Timeline
            title="Your arrival"
            width={width}
            start={arrival}
            length={length}
          />
          <Timeline
            title={delta ? 'Suggested arrival' : 'Keep your arrival'}
            width={width}
            start={result.start}
            length={length}
          />
          <div className={styles.impact} role="status">
            <div>{delta ? '+' + result.recovered + ' min' : 'No shift'}</div>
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
        </section>
      </div>
      <footer>
        Sandbox example · No reservation or payment. The booking picker suggests
        changes of up to five minutes. You decide whether to accept.
      </footer>
    </main>
  );
}
