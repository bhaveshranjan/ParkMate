'use client';
import { useState, useEffect, useRef } from 'react';
import { misplacedPin } from '../lib/booking';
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
  delegated: boolean;
  delegate: string | null;
  arrival: {
    city: string;
    address: string;
    notes: string;
    lat: number;
    lng: number;
  } | null;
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
  recentGuard,
  remember,
}: {
  recentGuard?: string;
  remember?: (id: string) => void;
  token: string;
  id: string;
  role: Role;
  name?: string | null;
}) {
  const [delegate, setDelegate] = useState('');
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
        if (action === 'delegate') remember?.(delegate);
        if (action === 'revoke') remember?.('');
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
          {driver && v.delegated && (
            <strong>
              A gate attendant has been assigned. Confirm their identity with
              your host before sharing a code.
            </strong>
          )}
          {role === 'HOST' && !v.departed && (
            <details>
              <summary>
                Gate handover ·{' '}
                {v.delegated ? 'attendant assigned' : 'assign attendant'}
              </summary>
              <p>
                For this booking only. A trusted Host account can see the bay
                name, time, driver name and registration during the visit and
                confirm codes. Exit access ends two hours after the booked end.
                You can still handle either check yourself.
              </p>
              {v.delegated && (
                <>
                  <p>Attendant ID · {v.delegate}</p>
                  <button disabled={busy} onClick={() => perform('revoke')}>
                    Revoke gate access
                  </button>
                </>
              )}
              {recentGuard && !v.delegated && (
                <button
                  disabled={busy}
                  onClick={() => setDelegate(recentGuard)}
                >
                  Use last attendant · ending {recentGuard.slice(-6)}
                </button>
              )}
              <label>
                Attendant’s Host ID
                <input
                  autoComplete="off"
                  value={delegate}
                  onChange={(e) => setDelegate(e.target.value.trim())}
                />
              </label>
              <button
                disabled={busy || !delegate}
                onClick={() => {
                  if (
                    window.confirm(
                      'Allow this account to check this visit in and out? Verify the ID in person first.',
                    )
                  )
                    void perform('delegate', { delegate });
                }}
              >
                Assign for this visit
              </button>
            </details>
          )}
          {v.arrival && (
            <>
              <strong>{v.arrival.address}</strong>
              <span>{v.arrival.notes}</span>
              {misplacedPin(v.arrival.city ?? '', v.arrival) ? (
                <strong>
                  Pin outside city. Ask the host to correct it before
                  travelling.
                </strong>
              ) : (
                <>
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
                  <a
                    target="_blank"
                    rel="noreferrer"
                    href={
                      'https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=' +
                      encodeURIComponent(v.arrival.lat + ',' + v.arrival.lng)
                    }
                  >
                    Directions to entrance ↗
                  </a>
                  <small>
                    Opening directions shares the entrance pin with the map
                    provider.
                  </small>
                </>
              )}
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
                    Share the code in person only with the host or assigned
                    attendant. A replacement invalidates the old code. Codes
                    expire after five minutes.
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
          {driver && !v.entered && (
            <details>
              <summary>Host missing or bay blocked?</summary>
              <p>
                Stay outside the gate. Open an Access or Overstay case below,
                include your arrival time and request relocation or a refund
                review. Escalate the case if unresolved. A replacement booking
                is separate. Refunds need review and are not automatic.
              </p>
              <a href="#find">Check another space ↗</a>
            </details>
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

type Shift = {
  id: string;
  name: string;
  start: string;
  end: string;
  driver: string;
  plate: string | null;
  inside: boolean;
};
type Alert = {
  id: string;
  kind: 'waiting' | 'late';
  name: string;
  city: string;
  start: string;
  end: string;
};
function GateRow({
  row,
  token,
  reload,
}: {
  row: Shift;
  token: string;
  reload: () => void;
}) {
  const [code, setCode] = useState(''),
    [ok, setOk] = useState(false),
    [busy, setBusy] = useState(false),
    [note, setNote] = useState('');
  async function submit() {
    setBusy(true);
    try {
      await apiFetch(
        '/visits/' + row.id,
        {
          method: 'POST',
          body: JSON.stringify({
            action: row.inside ? 'leave' : 'enter',
            plate: row.plate,
            checked: ok,
            code,
          }),
        },
        token,
      );
      setNote('Confirmed.');
      setCode('');
      setOk(false);
      reload();
    } catch (e) {
      setNote((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={s.item}>
      <strong>
        {row.name} · {time(row.start)} – {time(row.end)}
      </strong>
      <p>
        {row.driver} · {row.plate || 'Waiting for registration'}
      </p>
      {row.plate && (
        <>
          <label className={s.check}>
            <input
              type="checkbox"
              checked={ok}
              onChange={(e) => setOk(e.target.checked)}
            />
            {row.inside
              ? 'I checked the bay is clear'
              : 'I matched the driver and registration in person'}
          </label>
          <label>
            Driver’s one-time code
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              inputMode="numeric"
              maxLength={6}
            />
          </label>
          <button disabled={busy || !ok || code.length !== 6} onClick={submit}>
            Confirm {row.inside ? 'exit' : 'entry'}
          </button>
        </>
      )}
      <span role="status">{note}</span>
    </div>
  );
}
export function HandoverDesk({
  token,
  account,
  host,
  find,
}: {
  token: string;
  account: string;
  host: boolean;
  find: (alert: Alert) => void;
}) {
  const sent = useRef(new Set<string>());
  const [notify, enable] = useState(false),
    [notice, setNotice] = useState('');
  async function toggleAlerts() {
    if (notify) {
      enable(false);
      setNotice('');
      return;
    }
    try {
      if (
        typeof Notification !== 'undefined' &&
        (await Notification.requestPermission()) === 'granted'
      ) {
        enable(true);
        setNotice('Silent alerts enabled for this tab.');
        return;
      }
    } catch {}
    setNotice(
      'Browser notifications unavailable. Keep the page visible for in-app alerts.',
    );
  }
  const [alerts, setAlerts] = useState<Alert[]>([]),
    [gate, setGate] = useState<Shift[]>([]),
    [retry, setRetry] = useState(0),
    [error, setError] = useState('');
  useEffect(() => {
    let active = true,
      pending = false;
    const get = async () => {
      if (pending || (document.hidden && !notify)) return;
      pending = true;
      try {
        const [a, g] = await Promise.all([
          apiFetch<Alert[]>('/visits/alerts', {}, token),
          host
            ? apiFetch<Shift[]>('/visits/gate', {}, token)
            : Promise.resolve([]),
        ]);
        if (active) {
          if (notify && document.hidden) {
            for (const alert of a) {
              const key = alert.id + alert.kind;
              if (sent.current.has(key)) continue;
              try {
                const n = new Notification('ParkMate handover update', {
                  body: 'Open ParkMate to check the status of your visit.',
                  silent: true,
                  tag: 'parkmate-handover',
                });
                n.onclick = () => {
                  window.focus();
                  n.close();
                };
                sent.current.add(key);
              } catch {
                setNotice('This browser only supports in-app alerts.');
              }
            }
          }
          setAlerts(a);
          setGate(g);
          setError('');
        }
      } catch {
        if (active) {
          setGate([]);
          setAlerts([]);
          setError(
            'Live handover checks are unavailable. Refresh to try again.',
          );
        }
      } finally {
        pending = false;
      }
    };
    const timer = setInterval(get, 30000);
    document.addEventListener('visibilitychange', get);
    void get();
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', get);
    };
  }, [token, host, retry, notify]);
  const reload = () => setRetry((r) => r + 1);
  return (
    <div className={s.soft}>
      <div className={s.title}>
        <strong>Handover updates</strong>
        <button onClick={reload}>Refresh status</button>
      </div>
      <small>
        Checks every 30 seconds while visible. Optional silent notifications
        also check while this tab is in the background. Browsers can delay or
        suspend checks. Closing the tab stops them.
      </small>
      <button onClick={toggleAlerts}>
        {notify ? 'Stop background alerts' : 'Enable background alerts'}
      </button>
      {notice && <small role="status">{notice}</small>}
      {error && <span role="alert">{error}</span>}
      {alerts.map((a) => (
        <div key={a.id} className={s.error} role="alert">
          <b>
            {a.name} · {time(a.start)}
          </b>
          <p>
            {a.kind === 'late'
              ? 'The booked end has passed. Complete the exit check or open an Overstay case.'
              : 'Previous vehicle or handover pending. Wait outside. Open an Access case in this booking to request help or a refund review.'}
          </p>
          {!host && a.kind === 'waiting' && (
            <button onClick={() => find(a)}>
              Find alternatives in {a.city}
            </button>
          )}
        </div>
      ))}
      {host && (
        <>
          <details>
            <summary>My gate attendant ID</summary>
            <p>
              Share this ID only with the host assigning you a visit. Never
              share your login.
            </p>
            <code>{account}</code>
          </details>
          {gate.map((row) => (
            <GateRow
              key={row.id + String(row.inside) + row.plate}
              row={row}
              token={token}
              reload={reload}
            />
          ))}
          <small>
            {gate.length} delegated checks now. Assigned visits appear at the
            booked start.
          </small>
        </>
      )}
    </div>
  );
}
