'use client';
import { useState, useEffect } from 'react';
import { apiFetch } from '../lib/api';
import s from './tools.module.css';
type Ticket = {
  id: string;
  category: string;
  closed: boolean;
  mine: boolean;
  escalated: boolean;
  messages: { author: string; text: string; time: string }[];
};
type Visit = {
  arrival: { address: string; notes: string; lat: number; lng: number } | null;
  plate: string | null;
  entered: string;
  departed: string;
  canRate: boolean;
  stars: number;
  canEnter: boolean;
  canLeave: boolean;
  overdue: boolean;
  tickets: Ticket[];
};
type Role = 'DRIVER' | 'HOST' | 'ADMIN';
const time = (t: string) =>
  new Date(t).toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Kolkata',
  }) + ' IST';
export function VisitTools({
  token,
  id,
  role,
  name,
}: {
  token: string;
  id: string;
  role: Role;
  name?: string | null;
}) {
  const [visit, setVisit] = useState<Visit>(),
    [busy, setBusy] = useState(false),
    [note, setNote] = useState(''),
    [err, setErr] = useState(''),
    [plate, setPlate] = useState(''),
    [otp, setOtp] = useState(''),
    [checked, setChecked] = useState(false),
    [code, setCode] = useState<{ code: string; expires: string }>(),
    [rating, setRating] = useState(''),
    [stars, setStars] = useState(5),
    [text, setText] = useState(''),
    [category, setCategory] = useState('Access'),
    [replies, setReplies] = useState<Record<string, string>>({});
  const driver = role === 'DRIVER',
    admin = role === 'ADMIN';
  async function perform(
    action?: string,
    fields: Record<string, unknown> = {},
  ) {
    setBusy(true);
    setNote('');
    setErr('');
    try {
      if (action) {
        const r = await apiFetch<{ code?: string; expires: string }>(
          '/visits/' + id,
          { method: 'POST', body: JSON.stringify({ action, ...fields }) },
          token,
        );
        setCode(r.code ? { code: r.code, expires: r.expires } : undefined);
        setChecked(false);
        setOtp('');
        setText('');
        setReplies({});
        setNote(action === 'rate' ? 'Review published.' : 'Saved.');
      }
      const current = await apiFetch<Visit>('/visits/' + id, {}, token);
      setVisit(current);
      if (current.departed || (!current.canEnter && !current.canLeave))
        setCode(undefined);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const v = visit;
  const entering = v?.canEnter;
  return (
    <div className={s.actions}>
      <button
        type="button"
        disabled={busy}
        onClick={() => (v ? setVisit(undefined) : void perform())}
      >
        {v
          ? 'Hide details'
          : admin
            ? 'View support case'
            : 'Access, review & help'}
      </button>
      {v && (
        <div className={s.item}>
          <div className={s.title}>
            <strong>{admin ? 'Support inbox' : 'Visit details'}</strong>
            <button disabled={busy} onClick={() => void perform()}>
              Refresh visit
            </button>
          </div>
          {v.arrival && (
            <>
              <strong>{v.arrival.address}</strong>
              <span>{v.arrival.notes}</span>
              <a
                href={
                  'https://www.openstreetmap.org/?mlat=' +
                  v.arrival.lat +
                  '&mlon=' +
                  v.arrival.lng
                }
                target="_blank"
                rel="noreferrer"
              >
                Open entrance map ↗
              </a>
            </>
          )}
          {v.entered && (
            <span>
              Driver and vehicle checked in person · {time(v.entered)}
            </span>
          )}
          {v.departed && <span>Departure confirmed · {time(v.departed)}</span>}
          {v.overdue && (
            <strong role="alert" className={s.error}>
              Overstay · departure still pending. Contact the other party below.
              The next entry is blocked.
            </strong>
          )}
          {!admin && !v.entered && !entering && (
            <small>
              Entry opens at the booked start and closes at the end. Refresh
              here when you arrive. The host checks the driver and vehicle in
              person. Use test details only.
            </small>
          )}
          {!admin && (entering || v.canLeave) && (
            <>
              <strong>{entering ? 'Arrival' : 'Departure'} check</strong>
              {driver ? (
                <>
                  {entering && (
                    <label>
                      Test registration number
                      <input
                        value={plate}
                        placeholder="TEST1234"
                        maxLength={14}
                        onChange={(e) =>
                          setPlate(
                            e.target.value
                              .toUpperCase()
                              .replace(/[^A-Z0-9]/g, ''),
                          )
                        }
                      />
                    </label>
                  )}
                  <small>
                    Share the code in person with the host only. A replacement
                    invalidates the old code. Codes expire after five minutes.
                  </small>
                  <button
                    disabled={busy}
                    onClick={() =>
                      perform(
                        entering ? 'entry-code' : 'exit-code',
                        entering ? { plate } : {},
                      )
                    }
                  >
                    Generate {entering ? 'entry' : 'exit'} code
                  </button>
                  {code && (
                    <strong role="status">
                      {code.code} · expires {time(code.expires)}
                    </strong>
                  )}
                </>
              ) : (
                <>
                  <strong>
                    {name} · {v.plate || 'Waiting for driver registration'}
                  </strong>
                  <small>
                    Match this name and registration to the arriving driver and
                    vehicle. For exit, check the bay is clear. No government or
                    registry check is performed.
                  </small>
                  <label className={s.check}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => setChecked(e.target.checked)}
                    />
                    {entering
                      ? 'I checked the driver and plate'
                      : 'I checked the vehicle has left'}
                  </label>
                  <label>
                    One-time code
                    <input
                      value={otp}
                      inputMode="numeric"
                      maxLength={6}
                      onChange={(e) => setOtp(e.target.value)}
                    />
                  </label>
                  <button
                    disabled={busy || !checked || !v.plate || otp.length !== 6}
                    onClick={() =>
                      perform(entering ? 'enter' : 'leave', {
                        code: otp,
                        checked,
                        plate: v.plate,
                      })
                    }
                  >
                    Confirm {entering ? 'entry' : 'exit'}
                  </button>
                </>
              )}
            </>
          )}
          {v.stars && <strong>Rated {v.stars}/5</strong>}
          {driver && v.canRate && (
            <>
              <label>
                Rate this visit
                <select
                  value={stars}
                  onChange={(e) => setStars(+e.target.value)}
                >
                  {[5, 4, 3, 2, 1].map((n) => (
                    <option key={n} value={n}>
                      {n} / 5
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Public review · omit names, codes and addresses
                <textarea
                  maxLength={320}
                  value={rating}
                  onChange={(e) => setRating(e.target.value)}
                />
              </label>
              <button
                disabled={busy || !rating.trim()}
                onClick={() => perform('rate', { stars, text: rating })}
              >
                Publish review
              </button>
            </>
          )}
          <strong>Booking support</strong>
          <small>
            Messages are shared with the other party. Escalated cases go to the
            sandbox administrator queue. No live emergency response. Never post
            passwords or gate codes.
          </small>
          {v.tickets.map((t) => (
            <div className={s.soft} key={t.id}>
              <b>
                {t.category} ·{' '}
                {t.closed ? 'Resolved' : t.escalated ? 'Escalated' : 'Open'} · #
                {t.id.slice(0, 8)}
              </b>
              {t.messages.map((m, i) => (
                <div key={i}>
                  <small>
                    {m.author} · {time(m.time)}
                  </small>
                  <div>{m.text}</div>
                </div>
              ))}
              {!t.closed && (
                <>
                  <label>
                    Reply
                    <textarea
                      maxLength={600}
                      value={replies[t.id] || ''}
                      onChange={(e) =>
                        setReplies({ ...replies, [t.id]: e.target.value })
                      }
                    />
                  </label>
                  <div className={s.row}>
                    <button
                      disabled={busy || !replies[t.id]?.trim()}
                      onClick={() =>
                        perform('reply', { ticket: t.id, text: replies[t.id] })
                      }
                    >
                      Send reply
                    </button>
                    {!t.escalated && (
                      <button
                        disabled={busy}
                        onClick={() => perform('escalate', { ticket: t.id })}
                      >
                        Escalate
                      </button>
                    )}
                    {(t.mine || admin) && (
                      <button
                        disabled={busy}
                        onClick={() => perform('close', { ticket: t.id })}
                      >
                        Mark resolved
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          ))}
          {!admin && !v.tickets.some((t) => t.mine && !t.closed) && (
            <>
              <label>
                Report an issue
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  {['Access', 'Overstay', 'Damage', 'Payment', 'Other'].map(
                    (n) => (
                      <option key={n}>{n}</option>
                    ),
                  )}
                </select>
              </label>
              <label>
                What happened?
                <textarea
                  maxLength={600}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                />
              </label>
              <button
                disabled={busy || !text.trim()}
                onClick={() => perform('open', { category, text })}
              >
                Open case
              </button>
            </>
          )}
        </div>
      )}
      {note && <span role="status">{note}</span>}
      {err && (
        <div role="alert" className={s.error}>
          {err}
        </div>
      )}
    </div>
  );
}
export function SupportQueue({ token }: { token: string }) {
  const [cases, setCases] = useState<{ reservation_id: string }[]>([]),
    [error, setError] = useState('');
  useEffect(() => {
    apiFetch<typeof cases>('/visits/queue', {}, token)
      .then(setCases)
      .catch(() => setError('Could not load cases.'));
  }, [token]);
  return (
    <div className={s.box}>
      <h3>Escalated cases</h3>
      {error}
      {cases.map((c) => (
        <VisitTools
          role="ADMIN"
          key={c.reservation_id}
          id={c.reservation_id}
          token={token}
        />
      ))}
    </div>
  );
}
export function Reviews({
  id,
  count,
  rating,
}: {
  id: string;
  count: number;
  rating: number | null;
}) {
  const [items, setItems] = useState<{ stars: number; review: string }[]>([]),
    [error, setError] = useState('');
  if (!count) return <small>No verified reviews yet</small>;
  return (
    <details
      className={s.actions}
      onToggle={(e) => {
        if (e.currentTarget.open)
          apiFetch<typeof items>('/spaces/' + id + '/reviews')
            .then(setItems)
            .catch(() => setError('Could not load reviews.'));
      }}
    >
      <summary>
        ★ {rating} · {count} verified {count === 1 ? 'review' : 'reviews'}
      </summary>
      {error}
      {items.map((r, i) => (
        <p key={i}>
          {r.stars}/5 · {r.review}
        </p>
      ))}
    </details>
  );
}
