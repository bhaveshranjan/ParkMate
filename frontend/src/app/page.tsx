'use client';

import {
  Elements,
  PaymentElement,
  useElements,
  useStripe,
} from '@stripe/react-stripe-js';
import { loadStripe } from '@stripe/stripe-js';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../lib/api';
import styles from './page.module.css';

type Role = 'DRIVER' | 'HOST';
type SpaceType = 'APARTMENT' | 'OFFICE' | 'DRIVEWAY' | 'GARAGE' | 'OTHER';

type User = { id: string; email: string; displayName: string; role: Role | 'ADMIN' };
type Space = {
  id: string;
  name: string;
  description: string | null;
  spaceType: SpaceType;
  status: string;
  addressLine1: string;
  city: string;
  postalCode: string;
  countryCode: string;
  timezone: string;
  latitude: number;
  longitude: number;
  hourlyRateMinor: number;
};
type Availability = { intervals: { start: string; end: string }[] };
type Reservation = {
  id: string;
  spaceId?: string;
  spaceName: string | null;
  city: string | null;
  driverName?: string | null;
  driverEmail?: string | null;
  startAt: string;
  endAt: string;
  priceMinor: number;
  listPriceMinor: number;
  currencyCode: string;
  status: string;
  holdExpiresAt: string | null;
  isFreeBooking: boolean;
  paymentStatus?: string | null;
  payoutStatus?: string | null;
  payoutAmountMinor?: number | null;
  cancellationAllowed: boolean;
  cancellationRefundPercent: number | null;
  cancellationRefundAmountMinor: number | null;
  cancelledAt?: string | null;
  refundStatus?: string | null;
};
type Payment = { clientSecret: string | null; amountMinor: number; currencyCode: string; status: string };
type HostEarnings = {
  summary: {
    grossBookedMinor: number;
    paidMinor: number;
    pendingMinor: number;
    failedMinor: number;
    platformFeeMinor: number;
  };
  transfers: Array<{
    id: string;
    reservationId: string;
    status: string;
    amountMinor: number;
    platformFeeMinor: number;
    currencyCode: string;
    providerTransferId: string | null;
    spaceName: string;
    startAt: string;
    endAt: string;
  }>;
};
type ConnectStatus = {
  accountId: string | null;
  status: 'NOT_STARTED' | 'PENDING' | 'READY';
  transfersStatus: string | null;
  payoutsStatus: string | null;
  requirementsDue: string[];
  readyForTransfers: boolean;
};

const stripeKey = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
const stripePromise = stripeKey ? loadStripe(stripeKey) : null;
const spaceTypes: { value: SpaceType; label: string }[] = [
  { value: 'APARTMENT', label: 'Apartment' },
  { value: 'OFFICE', label: 'Office' },
  { value: 'DRIVEWAY', label: 'Driveway' },
  { value: 'GARAGE', label: 'Garage' },
  { value: 'OTHER', label: 'Other' },
];
const parkingProblems = [
  'Going to your favorite restaurant, but there is nowhere to park?',
  'Driving a cab all day and need a safe place to rest between rides?',
  'Meeting friends somewhere, but every nearby parking spot is full?',
  'Heading to a concert, stadium, or event and worried about parking?',
  'Working in the city and tired of circling the block for a space?',
  'Visiting someone in an apartment building with no guest parking?',
  'Need parking for only 20 minutes instead of paying for a full day?',
  'Running a quick errand but unable to find convenient parking?',
  'Delivering food or packages and need a nearby place to stop safely?',
  'Attending a meeting in an office area with limited parking?',
  'Traveling to a new city and unsure where you can park?',
  'Need a safe overnight parking spot while visiting someone?',
  'Have an unused driveway or office parking space sitting empty all day?',
  'Leaving work and want to earn from your unused parking space?',
];

const tomorrow = () => {
  const value = new Date();
  value.setDate(value.getDate() + 1);
  return value.toISOString().slice(0, 10);
};
const toIso = (date: string, time: string) => new Date(`${date}T${time}:00`).toISOString();
const addMinutes = (time: string, minutes: number) => {
  const [hours, mins] = time.split(':').map(Number);
  return new Date(2000, 0, 1, hours, mins + minutes).toTimeString().slice(0, 5);
};
const formatMoney = (minor: number, currency = 'EUR') =>
  new Intl.NumberFormat('en', { style: 'currency', currency }).format(minor / 100);
const formatTime = (value: string) =>
  new Intl.DateTimeFormat('en', { hour: 'numeric', minute: '2-digit' }).format(new Date(value));

function PaymentPanel({ reservation, payment, onComplete }: { reservation: Reservation; payment: Payment; onComplete: (message: string) => void }) {
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!stripe || !elements) return;
    setBusy(true);
    setError('');
    const result = await stripe.confirmPayment({
      elements,
      confirmParams: { return_url: `${window.location.origin}/?payment=complete` },
      redirect: 'if_required',
    });
    if (result.error) setError(result.error.message ?? 'Payment could not be completed.');
    else onComplete('Payment submitted. Stripe will confirm the reservation through the webhook.');
    setBusy(false);
  }

  return (
    <form className={styles.paymentForm} onSubmit={submit}>
      <div className={styles.paymentSummary}><span>Reservation hold</span><strong>{formatMoney(payment.amountMinor, payment.currencyCode)}</strong></div>
      <PaymentElement />
      {error && <p className={styles.error}>{error}</p>}
      <button className={styles.primaryButton} disabled={busy || !stripe} type="submit">{busy ? 'Processing…' : `Pay ${formatMoney(payment.amountMinor, payment.currencyCode)}`}</button>
      <p className={styles.helpText}>Hold {reservation.id.slice(0, 8)} · expires soon</p>
    </form>
  );
}

export default function Home() {
  const [token, setToken] = useState<string | null>(() =>
    typeof window === 'undefined' ? null : window.localStorage.getItem('parkmate.accessToken'),
  );
  const [user, setUser] = useState<User | null>(null);
  const [spaces, setSpaces] = useState<Space[]>([]);
  const [selectedSpace, setSelectedSpace] = useState<Space | null>(null);
  const [availability, setAvailability] = useState<Availability | null>(null);
  const [selectedInterval, setSelectedInterval] = useState<{ start: string; end: string } | null>(null);
  const [city, setCity] = useState('');
  const [spaceType, setSpaceType] = useState<SpaceType | ''>('');
  const [date, setDate] = useState('');
  const [startTime, setStartTime] = useState('09:00');
  const [duration, setDuration] = useState(60);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authRole, setAuthRole] = useState<Role>('DRIVER');
  const [authForm, setAuthForm] = useState({ email: '', password: '', displayName: '' });
  const [hostForm, setHostForm] = useState({ name: '', description: '', spaceType: 'APARTMENT' as SpaceType, addressLine1: '', city: '', postalCode: '', countryCode: 'DE', timezone: 'Europe/Berlin', latitude: '52.52', longitude: '13.405', hourlyRate: '5' });
  const [schedule, setSchedule] = useState({ weekday: 1, startLocal: '09:00', endLocal: '17:00' });
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [checkout, setCheckout] = useState<{ reservation: Reservation; payment: Payment } | null>(null);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [hostReservations, setHostReservations] = useState<Reservation[]>([]);
  const [hostEarnings, setHostEarnings] = useState<HostEarnings | null>(null);
  const [connectStatus, setConnectStatus] = useState<ConnectStatus | null>(null);
  const [connectLoading, setConnectLoading] = useState(false);
  const endTime = useMemo(() => addMinutes(startTime, duration), [startTime, duration]);

  useEffect(() => {
    const savedToken = window.localStorage.getItem('parkmate.accessToken');
    if (savedToken) {
      apiFetch<User>('/auth/me', {}, savedToken).then((currentUser) => {
        setUser(currentUser);
        void loadAccountData(savedToken, currentUser);
      }).catch(() => window.localStorage.removeItem('parkmate.accessToken'));
      apiFetch<ConnectStatus>('/connect/status', {}, savedToken).then(setConnectStatus).catch(() => undefined);
    }
    apiFetch<Space[]>('/spaces').then(setSpaces).catch((cause) => setError(cause instanceof Error ? cause.message : 'Could not load spaces.'));
  }, []);

  async function loadAccountData(activeToken: string, currentUser: User) {
    try {
      const mine = await apiFetch<Reservation[]>('/reservations/mine', {}, activeToken);
      setReservations(mine);
      if (currentUser.role === 'HOST' || currentUser.role === 'ADMIN') {
        const [ownedReservations, earnings] = await Promise.all([
          apiFetch<Reservation[]>('/reservations/host', {}, activeToken),
          apiFetch<HostEarnings>('/host/earnings', {}, activeToken),
        ]);
        setHostReservations(ownedReservations);
        setHostEarnings(earnings);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load your account data.');
    }
  }

  async function searchSpaces(event?: FormEvent) {
    event?.preventDefault();
    try {
      setLoading(true); setError('');
      const params = new URLSearchParams();
      if (city.trim()) params.set('city', city.trim());
      if (spaceType) params.set('spaceType', spaceType);
      setSpaces(await apiFetch<Space[]>(`/spaces${params.size ? `?${params}` : ''}`));
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load spaces.'); }
    finally { setLoading(false); }
  }

  async function loadAvailability(space: Space, nextDate = date) {
    try {
      setSelectedSpace(space); setSelectedInterval(null); setError('');
      const resolvedDate = nextDate || tomorrow();
      if (!date) setDate(resolvedDate);
      const from = toIso(resolvedDate, '00:00');
      const next = new Date(`${resolvedDate}T00:00:00`); next.setDate(next.getDate() + 1);
      setAvailability(await apiFetch<Availability>(`/spaces/${space.id}/availability?from=${encodeURIComponent(from)}&to=${encodeURIComponent(next.toISOString())}`));
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load availability.'); }
  }

  async function submitAuth(event: FormEvent) {
    event.preventDefault();
    try {
      setLoading(true); setError('');
      const payload = authMode === 'register'
        ? { ...authForm, role: authRole }
        : { email: authForm.email, password: authForm.password };
      const response = await apiFetch<{ accessToken: string; user: User }>(`/auth/${authMode}`, { method: 'POST', body: JSON.stringify(payload) });
      window.localStorage.setItem('parkmate.accessToken', response.accessToken);
      setToken(response.accessToken); setUser(response.user); setMessage(`Welcome, ${response.user.displayName}.`);
      void loadAccountData(response.accessToken, response.user);
      if (response.user.role === 'HOST') {
        apiFetch<ConnectStatus>('/connect/status', {}, response.accessToken).then(setConnectStatus).catch(() => undefined);
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Authentication failed.'); }
    finally { setLoading(false); }
  }

  function signOut() {
    window.localStorage.removeItem('parkmate.accessToken'); setToken(null); setUser(null); setCheckout(null); setConnectStatus(null); setReservations([]); setHostReservations([]); setHostEarnings(null); setMessage('Signed out.');
  }

  async function cancelReservation(reservation: Reservation) {
    if (!token || !user) return;
    try {
      setLoading(true); setError('');
      const cancelled = await apiFetch<Reservation>(`/reservations/${reservation.id}/cancel`, { method: 'POST' }, token);
      setMessage(cancelled.refundStatus === 'PENDING'
        ? 'Reservation cancelled. Stripe is processing the refund.'
        : `Reservation cancelled. Refund: ${formatMoney(cancelled.cancellationRefundAmountMinor ?? 0, cancelled.currencyCode)}.`);
      await loadAccountData(token, user);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not cancel this reservation.');
    } finally {
      setLoading(false);
    }
  }

  async function startConnectOnboarding() {
    if (!token) return;
    try {
      setConnectLoading(true); setError('');
      const response = await apiFetch<{ url: string }>('/connect/onboarding', { method: 'POST' }, token);
      window.location.assign(response.url);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not start host verification.');
      setConnectLoading(false);
    }
  }

  async function openConnectDashboard() {
    if (!token) return;
    try {
      setConnectLoading(true); setError('');
      const response = await apiFetch<{ url: string }>('/connect/dashboard', { method: 'POST' }, token);
      window.location.assign(response.url);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not open the host dashboard.');
      setConnectLoading(false);
    }
  }

  async function reserveSelected() {
    if (!token) { setError('Sign in as a driver before reserving a space.'); return; }
    if (!selectedSpace) return;
    try {
      setLoading(true); setError('');
      const reservation = await apiFetch<Reservation>('/reservations/holds', { method: 'POST', headers: { 'Idempotency-Key': `web-${Date.now()}-${Math.random().toString(16).slice(2)}` }, body: JSON.stringify({ spaceId: selectedSpace.id, startAt: toIso(date, startTime), endAt: toIso(date, endTime) }) }, token);
      if (reservation.isFreeBooking) {
        setMessage('Booking confirmed — this is one of your first 10 free bookings.');
        if (user) await loadAccountData(token, user);
        return;
      }
      const payment = await apiFetch<Payment>(`/reservations/${reservation.id}/payment-intent`, { method: 'POST', headers: { 'Idempotency-Key': `payment-${reservation.id}` } }, token);
      setCheckout({ reservation, payment }); setMessage('Your time is held for checkout.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not create reservation.'); }
    finally { setLoading(false); }
  }

  async function createHostSpace(event: FormEvent) {
    event.preventDefault();
    if (!token) return;
    try {
      setLoading(true); setError('');
      const space = await apiFetch<Space>('/spaces', { method: 'POST', body: JSON.stringify({ ...hostForm, latitude: Number(hostForm.latitude), longitude: Number(hostForm.longitude), hourlyRateMinor: Math.round(Number(hostForm.hourlyRate) * 100) }) }, token);
      await apiFetch(`/spaces/${space.id}/availability`, { method: 'PUT', body: JSON.stringify({ windows: [schedule] }) }, token);
      await apiFetch(`/spaces/${space.id}/publish`, { method: 'POST' }, token);
      setMessage('Listing published. Drivers can now discover it.'); setHostForm((current) => ({ ...current, name: '', description: '' })); await searchSpaces();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not publish listing.'); }
    finally { setLoading(false); }
  }

  return (
    <main className={styles.shell}>
      <nav className={styles.navbar}><a className={styles.brand} href="#top"><span className={styles.brandMark}>P</span>parkmate</a><div className={styles.navLinks}><a href="#find">Find a space</a><a href="#host">List your space</a>{user ? <button className={styles.navButton} onClick={signOut}>Sign out</button> : <a href="#account">Sign in</a>}</div></nav>
      <section className={styles.hero} id="top"><div className={styles.heroCopy}><p className={styles.eyebrow}>Parking that fits your day</p><h1>Turn spare space into <em>easy arrivals.</em></h1><p className={styles.heroLead}>Find a trusted parking spot near home, work, or wherever the day takes you. Book only the minutes you need.</p><a className={styles.primaryButton} href="#find">Find a space</a></div><div className={styles.heroCard}><div className={styles.mapGrid} /><div className={`${styles.mapPin} ${styles.pinOne}`}>P</div><div className={`${styles.mapPin} ${styles.pinTwo}`}>P</div><div className={styles.mapCardLabel}><span className={styles.liveDot} /> Live availability</div></div></section>
      <section className={styles.trustRow}><div><strong>10 min</strong><span>shortest booking</span></div><div><strong>€5.00</strong><span>example hourly rate</span></div><div><strong>24/7</strong><span>spaces when you need them</span></div></section>

      <section className={styles.problemSection} aria-labelledby="parking-problems-title">
        <div className={styles.problemHeading}><div><p className={styles.eyebrow}>The parking problem</p><h2 id="parking-problems-title">Does this sound familiar?</h2></div><p>From a quick coffee stop to a full workday, parking problems show up when you least need them.</p></div>
        <div className={styles.problemRail} aria-label="Common parking problems">
          {parkingProblems.map((problem, index) => <article className={styles.problemSlide} key={problem}><span className={styles.problemNumber}>{String(index + 1).padStart(2, '0')}</span><h3>{problem}</h3><span className={styles.problemArrow}>↗</span></article>)}
          <article className={`${styles.problemSlide} ${styles.solutionSlide}`}><span className={styles.problemNumber}>✦</span><p className={styles.eyebrow}>One simple solution</p><h3>Every parking problem has a place at ParkMate.</h3><a className={styles.solutionLink} href="#find">Find your space <span>↗</span></a></article>
        </div>
        <p className={styles.railHint}>Scroll to explore the problems <span>→</span></p>
      </section>

      <section className={styles.section} id="find"><div className={styles.sectionHeading}><div><p className={styles.eyebrow}>For drivers</p><h2>Find your next spot</h2></div><p>Every listing shows the open intervals inside the host’s schedule, so short stays stay possible.</p></div><form className={styles.searchBar} onSubmit={searchSpaces}><label><span>Where</span><input value={city} onChange={(event) => setCity(event.target.value)} placeholder="City, neighbourhood, or postcode" /></label><label><span>Space type</span><select value={spaceType} onChange={(event) => setSpaceType(event.target.value as SpaceType | '')}><option value="">All spaces</option>{spaceTypes.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}</select></label><button className={styles.darkButton} type="submit" disabled={loading}>{loading ? 'Searching…' : 'Search spaces'}</button></form>{error && <p className={styles.errorBanner}>{error}</p>}{message && <p className={styles.successBanner}>{message}</p>}
        <div className={styles.contentGrid}><div className={styles.listColumn}>{spaces.length ? spaces.map((space) => <article className={`${styles.spaceCard} ${selectedSpace?.id === space.id ? styles.selectedCard : ''}`} key={space.id}><div className={styles.spaceVisual}><span>{space.spaceType === 'APARTMENT' ? 'APT' : space.spaceType === 'OFFICE' ? 'OFF' : 'P'}</span><div className={styles.visualLines} /></div><div className={styles.spaceBody}><div className={styles.cardTopline}><span className={styles.tag}>{space.spaceType}</span><strong>{formatMoney(space.hourlyRateMinor)}<small>/hr</small></strong></div><h3>{space.name}</h3><p>{space.addressLine1}, {space.city}</p><button className={styles.textButton} onClick={() => loadAvailability(space)}>See availability <span>↗</span></button></div></article>) : <div className={styles.emptyState}><span className={styles.emptyIcon}>⌖</span><h3>No published spaces yet</h3><p>Be the first host in this area, or try clearing the filters.</p></div>}</div>
          <aside className={styles.bookingPanel}>{selectedSpace ? <><div className={styles.panelHeader}><div><p className={styles.eyebrow}>Selected space</p><h3>{selectedSpace.name}</h3></div><button className={styles.closeButton} onClick={() => setSelectedSpace(null)} aria-label="Close">×</button></div><p className={styles.muted}>{selectedSpace.city} · {selectedSpace.timezone}</p><label className={styles.field}><span>Date</span><input type="date" min={date || undefined} value={date} onChange={(event) => { setDate(event.target.value); loadAvailability(selectedSpace, event.target.value); }} /></label><div className={styles.twoFields}><label className={styles.field}><span>Start</span><input type="time" value={startTime} onChange={(event) => setStartTime(event.target.value)} /></label><label className={styles.field}><span>Duration</span><select value={duration} onChange={(event) => setDuration(Number(event.target.value))}><option value={20}>20 minutes</option><option value={30}>30 minutes</option><option value={60}>1 hour</option><option value={120}>2 hours</option><option value={180}>3 hours</option></select></label></div>{availability && <div className={styles.intervals}><span className={styles.label}>Open intervals</span>{availability.intervals.length ? availability.intervals.map((interval) => <button className={`${styles.interval} ${selectedInterval?.start === interval.start ? styles.activeInterval : ''}`} key={interval.start} onClick={() => { setSelectedInterval(interval); setStartTime(new Date(interval.start).toTimeString().slice(0, 5)); }}>{formatTime(interval.start)} – {formatTime(interval.end)}</button>) : <p className={styles.muted}>No open intervals for this date.</p>}</div>}<div className={styles.bookingTotal}><span>Estimated total</span><strong>{formatMoney(Math.round(selectedSpace.hourlyRateMinor * duration / 60))}</strong><p className={styles.helpText}>Your first 10 bookings are free.</p></div><button className={styles.primaryButtonWide} disabled={loading} onClick={reserveSelected}>{loading ? 'Preparing hold…' : user ? 'Reserve this space' : 'Sign in to reserve'}</button></> : <div className={styles.placeholderPanel}><span className={styles.panelIcon}>✦</span><h3>Choose a space</h3><p>Select any listing to see live availability and book the exact time you need.</p></div>}</aside>
        </div>
      </section>

      <section className={styles.accountSection} id="account"><div className={styles.accountIntro}><p className={styles.eyebrow}>Your account</p><h2>{user ? `Good to see you, ${user.displayName}.` : 'Keep your parking plans in one place.'}</h2><p>{user ? `${user.role === 'HOST' ? 'Publish and manage your spaces.' : 'Your next reservation is only a few clicks away.'}` : 'Sign in to reserve a space, or create a host account to share an apartment or office spot.'}</p></div>{!user ? <form className={styles.accountCard} onSubmit={submitAuth}><div className={styles.tabs}><button type="button" className={authMode === 'login' ? styles.activeTab : ''} onClick={() => setAuthMode('login')}>Sign in</button><button type="button" className={authMode === 'register' ? styles.activeTab : ''} onClick={() => setAuthMode('register')}>Create account</button></div>{authMode === 'register' && <><label className={styles.field}><span>Name</span><input required value={authForm.displayName} onChange={(event) => setAuthForm({ ...authForm, displayName: event.target.value })} placeholder="Your name" /></label><label className={styles.field}><span>I am joining as</span><select value={authRole} onChange={(event) => setAuthRole(event.target.value as Role)}><option value="DRIVER">Driver</option><option value="HOST">Host</option></select></label></>}<label className={styles.field}><span>Email</span><input required type="email" value={authForm.email} onChange={(event) => setAuthForm({ ...authForm, email: event.target.value })} placeholder="you@example.com" /></label><label className={styles.field}><span>Password</span><input required minLength={authMode === 'register' ? 8 : 1} type="password" value={authForm.password} onChange={(event) => setAuthForm({ ...authForm, password: event.target.value })} placeholder="••••••••" /></label><button className={styles.darkButton} disabled={loading} type="submit">{loading ? 'Working…' : authMode === 'login' ? 'Sign in' : 'Create account'}</button></form> : <div className={styles.signedIn}><span className={styles.avatar}>{user.displayName.slice(0, 1).toUpperCase()}</span><div><strong>{user.email}</strong><p>{user.role} account</p></div><button className={styles.textButton} onClick={signOut}>Sign out</button></div>}</section>

      {user && <section className={styles.section} id="reservations"><div className={styles.sectionHeading}><div><p className={styles.eyebrow}>Your bookings</p><h2>Plans in one place</h2></div><p>See every booking, its payment state, and the refund you would receive if you cancel now.</p></div>{reservations.length ? <div className={styles.reservationList}>{reservations.map((reservation) => <article className={styles.reservationCard} key={reservation.id}><div><span className={styles.tag}>{reservation.status}</span><h3>{reservation.spaceName ?? 'Parking space'}</h3><p>{reservation.city ?? 'Location pending'} · {new Date(reservation.startAt).toLocaleString()}</p><p className={styles.helpText}>{reservation.isFreeBooking ? 'Promotional booking · host payout is platform-funded' : `Paid ${formatMoney(reservation.priceMinor, reservation.currencyCode)}`}</p></div><div className={styles.reservationActions}>{reservation.cancellationAllowed ? <><strong>{reservation.cancellationRefundPercent}% refund</strong><span className={styles.helpText}>{formatMoney(reservation.cancellationRefundAmountMinor ?? 0, reservation.currencyCode)} if cancelled now</span><button className={styles.outlineButton} disabled={loading} onClick={() => cancelReservation(reservation)}>Cancel booking</button></> : <span className={styles.helpText}>{reservation.status === 'CANCELLED' ? `Refund ${formatMoney(reservation.cancellationRefundAmountMinor ?? 0, reservation.currencyCode)}` : 'Cancellation unavailable'}</span>}</div></article>)}</div> : <div className={styles.emptyState}><span className={styles.emptyIcon}>⌖</span><h3>No bookings yet</h3><p>Your confirmed and held reservations will appear here.</p></div>}</section>}

      {user && (user.role === 'HOST' || user.role === 'ADMIN') && <section className={styles.section} id="host-activity"><div className={styles.sectionHeading}><div><p className={styles.eyebrow}>Host activity</p><h2>Bookings and earnings</h2></div><p>These totals come from ParkMate’s recorded reservations and transfer webhooks.</p></div>{hostEarnings && <div className={styles.earningsGrid}><div><span>Gross booked</span><strong>{formatMoney(hostEarnings.summary.grossBookedMinor)}</strong></div><div><span>Paid to host</span><strong>{formatMoney(hostEarnings.summary.paidMinor)}</strong></div><div><span>Pending transfers</span><strong>{formatMoney(hostEarnings.summary.pendingMinor)}</strong></div><div><span>Failed transfers</span><strong>{formatMoney(hostEarnings.summary.failedMinor)}</strong></div></div>}{hostReservations.length ? <div className={styles.reservationList}>{hostReservations.map((reservation) => <article className={styles.reservationCard} key={`host-${reservation.id}`}><div><span className={styles.tag}>{reservation.status}</span><h3>{reservation.spaceName ?? 'Parking space'}</h3><p>{reservation.driverName ?? reservation.driverEmail ?? 'Driver'} · {new Date(reservation.startAt).toLocaleString()}</p><p className={styles.helpText}>{reservation.paymentStatus ?? 'No payment required'} · {reservation.payoutStatus ? `payout ${reservation.payoutStatus.toLowerCase()}` : 'payout pending session completion'}</p></div><div className={styles.reservationActions}><strong>{formatMoney(reservation.payoutAmountMinor ?? reservation.listPriceMinor, reservation.currencyCode)}</strong><span className={styles.helpText}>host amount</span></div></article>)}</div> : <div className={styles.emptyState}><span className={styles.emptyIcon}>◌</span><h3>No host bookings yet</h3><p>Reservations for your published spaces will appear here.</p></div>}</section>}

      {user?.role === 'HOST' && <section className={styles.section} id="host"><div className={styles.sectionHeading}><div><p className={styles.eyebrow}>For hosts</p><h2>Share a space that sits idle</h2></div><p>Apartment and office spots can be available only during the hours you choose.</p></div><form className={styles.hostForm} onSubmit={createHostSpace}><div className={styles.formIntro}><span className={styles.stepNumber}>01</span><div><h3>Create a listing</h3><p>Tell drivers what they’ll find.</p></div></div><div className={styles.formFields}><label className={styles.field}><span>Listing name</span><input required value={hostForm.name} onChange={(event) => setHostForm({ ...hostForm, name: event.target.value })} placeholder="Quiet office spot near Mitte" /></label><label className={styles.field}><span>Space type</span><select value={hostForm.spaceType} onChange={(event) => setHostForm({ ...hostForm, spaceType: event.target.value as SpaceType })}>{spaceTypes.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}</select></label><label className={`${styles.field} ${styles.fullField}`}><span>Description</span><textarea value={hostForm.description} onChange={(event) => setHostForm({ ...hostForm, description: event.target.value })} placeholder="Covered, easy access, suitable for a small car…" /></label><label className={styles.field}><span>Address</span><input required value={hostForm.addressLine1} onChange={(event) => setHostForm({ ...hostForm, addressLine1: event.target.value })} placeholder="Street and number" /></label><label className={styles.field}><span>City</span><input required value={hostForm.city} onChange={(event) => setHostForm({ ...hostForm, city: event.target.value })} placeholder="Berlin" /></label><label className={styles.field}><span>Postcode</span><input required value={hostForm.postalCode} onChange={(event) => setHostForm({ ...hostForm, postalCode: event.target.value })} placeholder="10115" /></label><label className={styles.field}><span>Hourly rate (€)</span><input required min="0" step="0.50" type="number" value={hostForm.hourlyRate} onChange={(event) => setHostForm({ ...hostForm, hourlyRate: event.target.value })} /></label></div><div className={styles.formIntro}><span className={styles.stepNumber}>02</span><div><h3>Set recurring availability</h3><p>We’ll show the free gaps inside this window.</p></div></div><div className={styles.scheduleFields}><label className={styles.field}><span>Weekday</span><select value={schedule.weekday} onChange={(event) => setSchedule({ ...schedule, weekday: Number(event.target.value) })}><option value={1}>Monday</option><option value={2}>Tuesday</option><option value={3}>Wednesday</option><option value={4}>Thursday</option><option value={5}>Friday</option><option value={6}>Saturday</option><option value={7}>Sunday</option></select></label><label className={styles.field}><span>Available from</span><input type="time" value={schedule.startLocal} onChange={(event) => setSchedule({ ...schedule, startLocal: event.target.value })} /></label><label className={styles.field}><span>Available until</span><input type="time" value={schedule.endLocal} onChange={(event) => setSchedule({ ...schedule, endLocal: event.target.value })} /></label></div><button className={styles.primaryButtonWide} disabled={loading} type="submit">{loading ? 'Publishing…' : 'Publish listing'}</button></form></section>}

      {user?.role === 'HOST' && <section className={styles.connectSection} id="payouts"><div className={styles.connectCard}><div><p className={styles.eyebrow}>Host payouts</p><h2>Get paid for every booking</h2><p>Stripe verifies your identity and payout details before ParkMate can route booking proceeds to you.</p></div><div className={styles.connectState}><span className={`${styles.statusPill} ${connectStatus?.readyForTransfers ? styles.readyPill : ''}`}>{connectStatus?.status === 'READY' ? 'Ready for payouts' : connectStatus?.status === 'PENDING' ? 'Verification in progress' : 'Setup required'}</span><p>{connectStatus?.requirementsDue?.length ? `${connectStatus.requirementsDue.length} verification item(s) still due.` : 'Complete Stripe onboarding to unlock transfers and payouts.'}</p><div className={styles.connectActions}><button className={styles.primaryButton} disabled={connectLoading} onClick={startConnectOnboarding}>{connectLoading ? 'Opening…' : connectStatus?.accountId ? 'Continue verification' : 'Start payout setup'}</button>{connectStatus?.accountId && <button className={styles.outlineButton} disabled={connectLoading || !connectStatus.readyForTransfers} onClick={openConnectDashboard}>Open earnings dashboard</button>}</div></div></div></section>}
      <footer className={styles.footer}><a className={styles.brand} href="#top"><span className={styles.brandMark}>P</span>parkmate</a><span>Make room for better arrivals.</span></footer>
      {checkout && <div className={styles.modalBackdrop}><div className={styles.checkoutModal}><div className={styles.panelHeader}><div><p className={styles.eyebrow}>Secure checkout</p><h2>Finish your booking</h2></div><button className={styles.closeButton} onClick={() => setCheckout(null)} aria-label="Close">×</button></div>{stripePromise && checkout.payment.clientSecret ? <Elements stripe={stripePromise} options={{ clientSecret: checkout.payment.clientSecret, appearance: { theme: 'stripe', variables: { colorPrimary: '#255c48', borderRadius: '10px' } } }}><PaymentPanel reservation={checkout.reservation} payment={checkout.payment} onComplete={setMessage} /></Elements> : <div className={styles.placeholderPanel}><h3>Stripe publishable key is not configured</h3><p>Add NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY to the frontend environment, then reload the page. Your reservation hold is active while you do that.</p></div>}</div></div>}
    </main>
  );
}
