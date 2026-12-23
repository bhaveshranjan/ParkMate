'use client';

import { useState } from 'react';
import { openings, samples, timeAt } from '../lib/sample';
import s from './try-parking.module.css';

export default function TryParking() {
  const [index, setIndex] = useState(0);
  const [stay, setStay] = useState(20);
  const [picked, setPicked] = useState<number | null>(null);
  const [reserved, setReserved] = useState(false);
  const sample = samples[index];
  const choices = openings(index, stay);
  const start = picked ?? choices[0];
  const end = start + stay / 10;
  const price = (
    Math.ceil((sample.rate * 100 * stay) / 60) / 100
  ).toLocaleString('en-IN');
  return (
    <section
      className={s.ticket}
      id="demo"
      aria-label="Interactive parking demo"
    >
      <div className={s.head}>
        <span className={s.kicker}>Try a booking</span>
        <span className={s.badge}>Demo · No sign-in</span>
      </div>
      <div className={s.sites}>
        {samples.map((place, i) => (
          <button
            type="button"
            key={place.city}
            disabled={reserved}
            aria-pressed={index === i}
            onClick={() => {
              setIndex(i);
              setPicked(null);
              setStay(20);
            }}
          >
            {place.city}
          </button>
        ))}
      </div>
      <div className={s.spot}>
        <strong>{sample.area} · Example</strong>
        <span>₹{sample.rate} / hour</span>
      </div>
      <div className={s.cells} aria-hidden="true">
        {Array.from({ length: 18 }, (_, i) => (
          <span
            key={i}
            data-state={
              i >= start && i < end
                ? reserved
                  ? 'saved'
                  : 'chosen'
                : sample.open.some(([a, b]) => i >= a && i < b)
                  ? 'open'
                  : 'busy'
            }
          />
        ))}
      </div>
      <div className={s.ticks} aria-hidden="true">
        {[0, 6, 12, 18].map((i) => (
          <span key={i}>{timeAt(i)}</span>
        ))}
      </div>
      <div className={s.legend}>
        <span>Open</span>
        <span>Occupied</span>
        <span>{reserved ? 'Reserved' : 'Selected'}</span>
      </div>
      <div className={s.line} />
      {reserved ? (
        <div className={s.confirmed} role="status">
          <strong>Demo booking confirmed</strong>
          <p>
            {sample.city} · {timeAt(start)}–{timeAt(end)} IST · ₹{price}
          </p>
          <p>This example stays in your browser. No payment was taken.</p>
        </div>
      ) : (
        <>
          <div className={s.inputs}>
            <label>
              Stay
              <select
                aria-label="Demo duration"
                value={stay}
                onChange={(e) => {
                  setStay(Number(e.target.value));
                  setPicked(null);
                }}
              >
                {[10, 20, 30, 60].map((n) => (
                  <option
                    key={n}
                    value={n}
                    disabled={!openings(index, n).length}
                  >
                    {n} min{!openings(index, n).length ? ' · full' : ''}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Start · IST
              <select
                aria-label="Demo start"
                value={start}
                onChange={(e) => setPicked(Number(e.target.value))}
              >
                {choices.map((i) => (
                  <option key={i} value={i}>
                    {timeAt(i)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className={s.total} aria-live="polite">
            <span>
              {timeAt(start)}–{timeAt(end)} · {stay} min
            </span>
            <strong>₹{price}</strong>
          </div>
        </>
      )}
      <button
        type="button"
        className={s.action}
        onClick={() => setReserved(!reserved)}
      >
        {reserved ? 'Cancel demo booking' : 'Reserve demo spot'}{' '}
        <span aria-hidden="true">{reserved ? '↶' : '→'}</span>
      </button>
    </section>
  );
}
