'use client';

import {
  Elements,
  PaymentElement,
  useElements,
  useStripe,
} from '@stripe/react-stripe-js';
import { loadStripe } from '@stripe/stripe-js';
import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '../lib/api';
import {
  bookingDays,
  backupCriteria,
  indiaTime,
  optionsFor,
  pageDays,
  shiftDate,
  slotSuggestion,
  misplacedPin,
  toIso,
  type Slot,
} from '../lib/booking';
import TryParking from './try-parking';
import styles from './page.module.css';
import ui from './tools.module.css';
import {
  Bays,
  CalendarEditor,
  PinPicker,
  emptyCalendar,
  Earnings,
} from './host-tools';
import { HandoverDesk, VisitTools, SupportQueue, Reviews } from './visits';
import {
  allTimes,
  Filters,
  Flexibility,
  Quote,
  Terms,
  MapResults,
  km,
  findMatches,
  type Match,
} from './discover';
import type { Point } from './area-map';

type Role = 'DRIVER' | 'HOST';
type SpaceType = 'APARTMENT' | 'OFFICE' | 'DRIVEWAY' | 'GARAGE' | 'OTHER';

type User = {
  id: string;
  email: string;
  displayName: string;
  role: Role | 'ADMIN';
};
type Space = {
  id: string;
  name: string;
  description: string | null;
  spaceType: SpaceType;
  status: string;
  area: Point;
  publicArea: string;
  photo: string | null;
  vehicleFit: string;
  bufferMinutes: number;
  rating: number | null;
  reviewCount: number;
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
  bookingProvider: 'stripe' | 'cashfree_sandbox';
  discountMinor: number;
  platformFeeMinor: number | null;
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
  payoutRetryable?: boolean;
  payoutAmountMinor?: number | null;
  cancellationAllowed: boolean;
  cancellationRefundPercent: number | null;
  cancellationRefundAmountMinor: number | null;
  cancelledAt?: string | null;
  refundStatus?: string | null;
};
type Payment = {
  provider?: string;
  paymentSessionId?: string;
  clientSecret: string | null;
  amountMinor: number;
  currencyCode: string;
  status: string;
};
type HostEarnings = {
  cashfreeSandbox: boolean;
  sandboxVendorReady: boolean;
  summary: {
    grossBookedMinor: number;
    awaitingReleaseMinor: number;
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

const indiaZone = 'Asia/Kolkata';
const today = () => indiaTime(Date.now()).slice(0, 10);
const dayLabel = (date: string) =>
  new Intl.DateTimeFormat('en-IN', {
    timeZone: indiaZone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(toIso(date, '00:00')));
const formatMoney = (minor: number, currency = 'INR') =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency }).format(
    minor / 100,
  );
const formatTime = (value: string) =>
  new Intl.DateTimeFormat('en-IN', {
    timeZone: indiaZone,
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(value));
const emptyAuth = { email: '', password: '', displayName: '' };
const emptyListing = {
  name: '',
  description: '',
  spaceType: 'APARTMENT' as SpaceType,
  addressLine1: '',
  city: '',
  postalCode: '',
  countryCode: 'IN',
  timezone: indiaZone,
  latitude: '',
  longitude: '',
  hourlyRate: '',
};
const defaultSchedule = emptyCalendar;

type CashfreeFactory = (args: { mode: 'sandbox' }) => {
  checkout(args: {
    paymentSessionId: string;
    redirectTarget: '_self';
  }): Promise<{ error?: { message: string } } | undefined>;
};
async function openCashfree(paymentSessionId: string) {
  const browser = window as Window & { Cashfree?: CashfreeFactory };
  if (!browser.Cashfree)
    await new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://sdk.cashfree.com/js/v3/cashfree.js';
      script.onload = () => resolve();
      script.onerror = () =>
        reject(new Error('Could not load Cashfree. Please retry.'));
      document.head.appendChild(script);
    });
  if (!browser.Cashfree) throw new Error('Cashfree is unavailable.');
  const result = await browser
    .Cashfree({ mode: 'sandbox' })
    .checkout({ paymentSessionId, redirectTarget: '_self' });
  if (result?.error) throw new Error(result.error.message);
}

function PaymentPanel({
  reservation,
  payment,
  onComplete,
}: {
  reservation: Reservation;
  payment: Payment;
  onComplete: (message: string) => void;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!stripe || !elements) return;
    setBusy(true);
    setError('');
    try {
      const result = await stripe.confirmPayment({
        elements,
        confirmParams: {
          return_url: `${window.location.origin}/?payment=complete`,
        },
        redirect: 'if_required',
      });
      if (result.error)
        setError(result.error.message ?? 'Payment could not be completed.');
      else
        onComplete(
          'Payment submitted. Stripe will confirm the reservation through the webhook.',
        );
    } catch {
      setError(
        'Could not verify payment. Check My bookings before trying again.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className={styles.paymentForm} onSubmit={submit}>
      <div className={styles.paymentSummary}>
        <span>Reservation hold</span>
        <strong>
          {formatMoney(payment.amountMinor, payment.currencyCode)}
        </strong>
      </div>
      <PaymentElement />
      {error && <p className={styles.error}>{error}</p>}
      <button
        className={styles.primaryButton}
        disabled={busy || !stripe}
        type="submit"
      >
        {busy
          ? 'Processing…'
          : `Pay ${formatMoney(payment.amountMinor, payment.currencyCode)}`}
      </button>
      <p className={styles.helpText}>
        Hold {reservation.id.slice(0, 8)} · expires soon
      </p>
    </form>
  );
}

export default function Home() {
  const [token, setToken] = useState<string | null>(() =>
    typeof window === 'undefined'
      ? null
      : window.localStorage.getItem('parkmate.accessToken'),
  );
  const [user, setUser] = useState<User | null>(null);
  const [criteria, setCriteria] = useState(allTimes);
  const [match, setMatch] = useState<Match>();
  const [reference, setReference] = useState<Point | null>(null);
  const [hostVersion, setHostVersion] = useState(0);
  const [spaces, setSpaces] = useState<Space[]>([]);
  const [finding, setFinding] = useState(true);
  const [failedSearch, setFailedSearch] = useState(false);
  const searchRequest = useRef(0);
  const [selectedSpace, setSelectedSpace] = useState<Space | null>(null);
  const [availability, setAvailability] = useState<Availability | null>(null);
  const [firstDay, setFirstDay] = useState('');
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [availabilityError, setAvailabilityError] = useState('');
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (
      !selectedSpace &&
      user?.role !== 'HOST' &&
      !reservations.some((r) => r.status === 'HOLD')
    )
      return;
    const tick = () => setNow(Date.now());
    const timer = window.setInterval(tick, 1000);
    window.addEventListener('focus', tick);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', tick);
    };
  }, [selectedSpace, reservations, user]);
  const [city, setCity] = useState('');
  const [spaceType, setSpaceType] = useState<SpaceType | ''>('');
  const [date, setDate] = useState('');
  const [startTime, setStartTime] = useState('09:00');
  const [duration, setDuration] = useState(60);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authRole, setAuthRole] = useState<Role>('DRIVER');
  const [authForm, setAuthForm] = useState(emptyAuth);
  const [hostForm, setHostForm] = useState(emptyListing);
  const [recentGuard, rememberGuard] = useState('');
  const [schedule, setSchedule] = useState(defaultSchedule);
  const [message, showMessage] = useState('');
  const [error, setError] = useState('');
  function setMessage(value: string) {
    setError('');
    showMessage(value);
  }
  const [loading, setLoading] = useState(false);
  const [checkout, setCheckout] = useState<{
    reservation: Reservation;
    payment: Payment;
  } | null>(null);
  const [hostReservations, setHostReservations] = useState<Reservation[]>([]);
  const [hostEarnings, setHostEarnings] = useState<HostEarnings | null>(null);
  const [connectStatus, setConnectStatus] = useState<ConnectStatus | null>(
    null,
  );
  const [connectLoading, setConnectLoading] = useState(false);
  const availabilityRequest = useRef(0);
  const startAt = useMemo(
    () => (date && startTime ? toIso(date, startTime) : ''),
    [date, startTime],
  );
  const endAt = startAt
    ? new Date(Date.parse(startAt) + duration * 60000).toISOString()
    : '';
  const days = useMemo(
    () =>
      availability ? bookingDays(firstDay, availability.intervals, now) : [],
    [firstDay, availability, now],
  );
  const slots = days.find((day) => day.date === date)?.slots ?? [];
  const { slot, options } = optionsFor(slots, startAt);
  const fits = options.includes(duration);
  const suggestion = fits
    ? slotSuggestion(
        slot,
        startAt,
        duration,
        selectedSpace?.bufferMinutes,
        criteria.flex,
        criteria.earlierOnly,
      )
    : null;
  const hasDates = days.some((day) => day.slots.length);
  function chooseSlot(interval: Slot) {
    setDate(indiaTime(Date.parse(interval.start)).slice(0, 10));
    setStartTime(indiaTime(Date.parse(interval.start)).slice(11, 16));
    const choices = optionsFor([interval], interval.start).options;
    setDuration((current) =>
      choices.includes(current) ? current : choices[choices.length - 1],
    );
  }

  function resetBooking() {
    availabilityRequest.current++;
    setSelectedSpace(null);
    setAvailabilityError('');
    setAvailability(null);
    setDate('');
    setStartTime('09:00');
    setDuration(60);
    setCheckout(null);
  }

  function resetAuth() {
    setAuthForm(emptyAuth);
    setAuthMode('login');
    setAuthRole('DRIVER');
  }

  useEffect(() => {
    if (!message) return;
    const timeout = window.setTimeout(() => showMessage(''), 5500);
    return () => window.clearTimeout(timeout);
  }, [message]);

  useEffect(() => {
    const savedToken = window.localStorage.getItem('parkmate.accessToken');
    if (
      new URLSearchParams(window.location.search).get('payment') === 'complete'
    ) {
      window.history.replaceState(null, '', '/#reservations');
    }
    if (savedToken) {
      apiFetch<User>('/auth/me', {}, savedToken)
        .then((currentUser) => {
          if (savedToken !== localStorage.getItem('parkmate.accessToken'))
            return;
          setUser(currentUser);
          if (window.location.hash === '#payouts')
            requestAnimationFrame(() =>
              document.getElementById('payouts')?.scrollIntoView(),
            );
          if (window.location.hash === '#reservations')
            requestAnimationFrame(() =>
              document.getElementById('reservations')?.scrollIntoView(),
            );
          void loadAccountData(savedToken, currentUser);
          if (currentUser.role === 'HOST') void loadConnectStatus(savedToken);
        })
        .catch(() => {
          if (savedToken !== localStorage.getItem('parkmate.accessToken'))
            return;
          localStorage.removeItem('parkmate.accessToken');
          setToken(null);
          setError('Could not restore your session. Please sign in again.');
        });
    }
    void runSearch('', '');
  }, []);

  async function loadConnectStatus(activeToken: string) {
    try {
      const status = await apiFetch<ConnectStatus>(
        '/connect/status',
        {},
        activeToken,
      );
      if (activeToken === localStorage.getItem('parkmate.accessToken'))
        setConnectStatus(status);
    } catch {
      if (activeToken === localStorage.getItem('parkmate.accessToken'))
        setError('Could not load payout status.');
    }
  }

  async function loadAccountData(activeToken: string, currentUser: User) {
    try {
      const mine = await apiFetch<Reservation[]>(
        '/reservations/mine',
        {},
        activeToken,
      );
      if (activeToken !== localStorage.getItem('parkmate.accessToken')) return;
      setNow(Date.now());
      setReservations(mine);
      if (currentUser.role === 'HOST' || currentUser.role === 'ADMIN') {
        const [ownedReservations, earnings] = await Promise.all([
          apiFetch<Reservation[]>('/reservations/host', {}, activeToken),
          apiFetch<HostEarnings>('/host/earnings', {}, activeToken),
        ]);
        if (activeToken !== localStorage.getItem('parkmate.accessToken'))
          return;
        setHostReservations(ownedReservations);
        setHostEarnings(earnings);
      }
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Could not load your account data.',
      );
    }
  }

  async function runSearch(place: string, kind: string, filters = allTimes) {
    const request = ++searchRequest.current;
    setFinding(true);
    setFailedSearch(false);
    try {
      const params = new URLSearchParams();
      if (place.trim()) params.set('city', place.trim());
      if (kind) params.set('spaceType', kind);
      const results = await apiFetch<Space[]>(
        `/spaces${params.size ? `?${params}` : ''}`,
      );
      const matches = await findMatches(results, filters);
      if (request === searchRequest.current) {
        setSpaces(results);
        setMatch(matches);
      }
    } catch {
      if (request === searchRequest.current) {
        setSpaces([]);
        setFailedSearch(true);
      }
    } finally {
      if (request === searchRequest.current) setFinding(false);
    }
  }

  function searchSpaces(event: FormEvent) {
    event.preventDefault();
    setError('');
    resetBooking();
    void runSearch(city, spaceType, criteria);
  }

  async function loadAvailability(
    space: Space,
    nextDate = today(),
    desired?: typeof allTimes,
  ) {
    const request = ++availabilityRequest.current;
    setSelectedSpace(space);
    setAvailabilityError('');
    setDate('');
    setStartTime('');
    setDuration(60);
    setAvailability(null);
    setError('');
    const resolvedDate = nextDate || today();
    setFirstDay(resolvedDate);
    try {
      const from = toIso(resolvedDate, '00:00');
      const to = toIso(shiftDate(resolvedDate, pageDays), '00:00');
      const result = await apiFetch<Availability>(
        `/spaces/${space.id}/availability?${new URLSearchParams({ from, to })}`,
      );
      if (request !== availabilityRequest.current) return;
      const current = Date.now();
      const first = bookingDays(resolvedDate, result.intervals, current).find(
        (day) => day.slots.length,
      );
      setNow(current);
      setAvailability(result);
      if (desired?.date) {
        setDate(desired.date);
        setStartTime(desired.time);
        setDuration(desired.length);
      } else if (first) chooseSlot(first.slots[0]);
    } catch {
      if (request === availabilityRequest.current)
        setAvailabilityError('Could not load available times. Try again.');
    }
  }

  async function submitAuth(event: FormEvent) {
    event.preventDefault();
    try {
      setLoading(true);
      setError('');
      const payload =
        authMode === 'register'
          ? { ...authForm, role: authRole }
          : { email: authForm.email, password: authForm.password };
      const response = await apiFetch<{ accessToken: string; user: User }>(
        `/auth/${authMode}`,
        { method: 'POST', body: JSON.stringify(payload) },
      );
      window.localStorage.setItem('parkmate.accessToken', response.accessToken);
      resetAuth();
      setToken(response.accessToken);
      setUser(response.user);
      setMessage(`Welcome, ${response.user.displayName}.`);
      window.location.hash =
        response.user.role === 'HOST'
          ? 'host'
          : selectedSpace
            ? 'booking'
            : 'find';
      void loadAccountData(response.accessToken, response.user);
      if (response.user.role === 'HOST') {
        void loadConnectStatus(response.accessToken);
      }
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Authentication failed.',
      );
    } finally {
      setLoading(false);
    }
  }

  function signOut() {
    window.localStorage.removeItem('parkmate.accessToken');
    rememberGuard('');
    setToken(null);
    setUser(null);
    setCheckout(null);
    setConnectStatus(null);
    setReservations([]);
    setHostReservations([]);
    setHostEarnings(null);
    resetAuth();
    resetBooking();
    setHostForm(emptyListing);
    setSchedule(defaultSchedule);
    setError('');
    setMessage('You’re signed out of ParkMate.');
    window.location.hash = 'account';
  }

  async function cancelReservation(reservation: Reservation) {
    if (!token || !user) return;
    try {
      setLoading(true);
      setError('');
      const cancelled = await apiFetch<Reservation>(
        `/reservations/${reservation.id}/cancel`,
        { method: 'POST' },
        token,
      );
      setMessage(
        cancelled.refundStatus === 'PENDING'
          ? 'Reservation cancelled. Your refund is processing.'
          : `Reservation cancelled. Refund: ${formatMoney(cancelled.cancellationRefundAmountMinor ?? 0, cancelled.currencyCode)}.`,
      );
      await loadAccountData(token, user);
      if (selectedSpace) await loadAvailability(selectedSpace);
      void runSearch(city, spaceType, criteria);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Could not cancel this reservation.',
      );
    } finally {
      setLoading(false);
    }
  }

  async function releaseHostBooking(booking: Reservation) {
    if (!token || !user) return;
    setLoading(true);
    setError('');
    try {
      const action =
        booking.status === 'COMPLETED' ? 'payout/retry' : 'complete';
      const transfer = await apiFetch<{ status: string }>(
        `/reservations/${booking.id}/${action}`,
        { method: 'POST' },
        token,
      );
      setMessage(
        transfer.status === 'PAID'
          ? 'Transfer recorded. Check your earnings.'
          : transfer.status === 'FAILED'
            ? 'Transfer needs review. Contact ParkMate support.'
            : 'Transfer pending verification.',
      );
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Could not release earnings.',
      );
    } finally {
      await loadAccountData(token, user);
      setLoading(false);
    }
  }

  async function startConnectOnboarding() {
    if (!token) return;
    try {
      setConnectLoading(true);
      setError('');
      const response = await apiFetch<{ url: string }>(
        '/connect/onboarding',
        { method: 'POST' },
        token,
      );
      window.location.assign(response.url);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Could not start host verification.',
      );
      setConnectLoading(false);
    }
  }

  async function openConnectDashboard() {
    if (!token) return;
    try {
      setConnectLoading(true);
      setError('');
      const response = await apiFetch<{ url: string }>(
        '/connect/dashboard',
        { method: 'POST' },
        token,
      );
      window.location.assign(response.url);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Could not open the host dashboard.',
      );
      setConnectLoading(false);
    }
  }

  async function resumeCheckout(reservation: Reservation) {
    if (!token || !user) return;
    setLoading(true);
    setError('');
    try {
      const payment = await apiFetch<Payment>(
        `/reservations/${reservation.id}/payment-intent`,
        {
          method: 'POST',
          headers: { 'Idempotency-Key': `payment-${reservation.id}` },
        },
        token,
      );
      if (payment.status === 'processing' || payment.status === 'succeeded') {
        setMessage('Payment submitted. Check My bookings for confirmation.');
      } else if (
        payment.provider === 'cashfree_sandbox' &&
        payment.paymentSessionId
      ) {
        setCheckout({ reservation, payment });
      } else if (payment.clientSecret && payment.status !== 'canceled') {
        setCheckout({ reservation, payment });
      } else {
        setError('Checkout is unavailable. Check your hold in My bookings.');
      }
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Unable to start checkout. Retry from My bookings.',
      );
    } finally {
      await loadAccountData(token, user);
      setLoading(false);
    }
  }

  async function reserveSelected(expectedMinor?: number) {
    if (!token) {
      resetAuth();
      window.location.hash = 'account';
      return;
    }
    if (
      !startAt ||
      !selectedSpace ||
      !fits ||
      Date.parse(startAt) <= Date.now()
    ) {
      setError('Choose a future time and duration within an open interval.');
      return;
    }
    try {
      setLoading(true);
      setError('');
      const reservation = await apiFetch<Reservation>(
        '/reservations/holds',
        {
          method: 'POST',
          headers: {
            'Idempotency-Key': `web-${Date.now()}-${Math.random().toString(16).slice(2)}`,
          },
          body: JSON.stringify({
            spaceId: selectedSpace.id,
            startAt,
            endAt,
            expectedMinor,
          }),
        },
        token,
      );
      // Store only search preferences in this tab. Storage failure must never interrupt checkout.
      try {
        sessionStorage.setItem(
          'parking-pref-' + reservation.id,
          JSON.stringify({
            size: criteria.size,
            flex: criteria.flex,
            earlierOnly: criteria.earlierOnly,
          }),
        );
      } catch {}
      void runSearch(city, spaceType, criteria);
      if (reservation.isFreeBooking) {
        resetBooking();
        window.location.hash = 'reservations';
        setMessage('Booking confirmed. Your discount covered the full price.');
        if (user) await loadAccountData(token, user);
        return;
      }
      resetBooking();
      window.location.hash = 'reservations';
      await resumeCheckout(reservation);
    } catch (cause) {
      if (
        cause instanceof Error &&
        /not available|no longer available|start in the future/i.test(
          cause.message,
        )
      ) {
        await loadAvailability(selectedSpace, firstDay);
        setError(
          'That slot is no longer available. Review the refreshed times before reserving.',
        );
      } else
        setError(
          cause instanceof Error
            ? cause.message
            : 'Could not create reservation.',
        );
    } finally {
      setLoading(false);
    }
  }

  async function createHostSpace(event: FormEvent) {
    event.preventDefault();
    if (!token) return;
    try {
      setLoading(true);
      setError('');
      if (schedule.windows.some((w) => w.startLocal >= w.endLocal)) {
        setError('Availability must end after it starts.');
        return;
      }
      if (
        misplacedPin(hostForm.city, {
          lat: Number(hostForm.latitude),
          lng: Number(hostForm.longitude),
        })
      ) {
        setError(
          'The entrance pin is far outside the listed city. Check your city and tap the correct entrance on the map.',
        );
        return;
      }
      const { hourlyRate, ...listing } = hostForm;
      const space = await apiFetch<Space>(
        '/spaces',
        {
          method: 'POST',
          body: JSON.stringify({
            ...listing,
            latitude: Number(hostForm.latitude),
            longitude: Number(hostForm.longitude),
            hourlyRateMinor: Math.round(Number(hourlyRate) * 100),
          }),
        },
        token,
      );
      await apiFetch(
        `/spaces/${space.id}/availability`,
        { method: 'PUT', body: JSON.stringify(schedule) },
        token,
      );
      await apiFetch(`/spaces/${space.id}/publish`, { method: 'POST' }, token);
      setMessage('Listing published. Drivers can now discover it.');
      setHostVersion((v) => v + 1);
      setCriteria(allTimes);
      setHostForm(emptyListing);
      setSchedule(defaultSchedule);
      setCity('');
      setSpaceType('');
      resetBooking();
      await runSearch('', '');
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Could not publish listing.',
      );
    } finally {
      setLoading(false);
    }
  }

  const visible = spaces.filter(
    (space) => !match || match.ids.includes(space.id),
  );
  if (reference)
    visible.sort(
      (a, b) =>
        Number(misplacedPin(a.city, a.area)) -
          Number(misplacedPin(b.city, b.area)) ||
        km(reference, a.area) - km(reference, b.area),
    );
  const choose = (space: Space, alternative?: string, otherDate?: string) => {
    const target = match?.criteria;
    void loadAvailability(
      space,
      otherDate || target?.date || today(),
      target?.date
        ? {
            ...target,
            date: otherDate || target.date,
            time: alternative || target.time,
          }
        : undefined,
    );
    document.getElementById('booking')?.scrollIntoView({ block: 'nearest' });
  };
  return (
    <main className={styles.shell}>
      {(message || error) && (
        <div
          className={styles.toast}
          role={error ? 'alert' : 'status'}
          data-error={!!error}
        >
          <span>{error || message}</span>
          <button
            type="button"
            aria-label="Dismiss message"
            onClick={() => {
              setError('');
              setMessage('');
            }}
          >
            ×
          </button>
        </div>
      )}
      <nav className={styles.navbar}>
        <a className={styles.brand} href="#top">
          <span className={styles.brandMark}>P</span>parkmate
        </a>
        <div className={styles.navLinks}>
          <a href="#find">Find a space</a>
          {!user ? (
            <a
              href="#account"
              onClick={() => {
                resetAuth();
                setAuthMode('register');
                setAuthRole('HOST');
              }}
            >
              List your space
            </a>
          ) : user.role === 'HOST' ? (
            <>
              <a href="#host">List your space</a>
              <a href="#host-activity">Earnings</a>
            </>
          ) : (
            <a href="#reservations">My bookings</a>
          )}
          {user ? (
            <button
              className={styles.navButton}
              disabled={loading || connectLoading}
              onClick={signOut}
            >
              Sign out
            </button>
          ) : (
            <a href="#account" onClick={resetAuth}>
              Sign in
            </a>
          )}
        </div>
      </nav>
      <section className={styles.hero} id="top">
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}>Flexible parking · India</p>
          <h1>
            Find a spot for <em>just ten minutes.</em>
          </h1>
          <p className={styles.heroLead}>
            Book a gap between reservations or put your spare driveway to work.
            Pick a start time and see the price before you commit.
          </p>
          <div className={styles.actions}>
            <a className={styles.primaryButton} href="#find">
              Find a space <span aria-hidden="true">↘</span>
            </a>
            <Link href="/demo">Explore 12 demo spaces ↗</Link>
            <Link href="/planner">Flexible starts ↗</Link>
          </div>
          <p className={styles.note}>
            Sandbox project · Use test details only. No real parking or
            payments.
          </p>
        </div>
        <TryParking />
      </section>

      <section className={styles.section} id="find">
        <div className={styles.sectionHeading}>
          <div>
            <p className={styles.eyebrow}>For drivers</p>
            <h2>Find your next spot</h2>
          </div>
          <p>
            Search by city, neighbourhood or PIN code. Pick a listing to see the
            next available time in IST.
          </p>
        </div>
        <div className={ui.soft}>
          <div className={ui.title}>
            <strong>Published inventory · sandbox</strong>
            <Link href="/demo">
              Browse 12 fictional listings without signing in ↗
            </Link>
          </div>
        </div>
        <Filters value={criteria} change={setCriteria} />
        <form className={styles.searchBar} onSubmit={searchSpaces}>
          <label>
            <span>Where</span>
            <input
              value={city}
              onChange={(event) => setCity(event.target.value)}
              placeholder="Try Bengaluru or a PIN code"
            />
          </label>
          <label>
            <span>Space type</span>
            <select
              value={spaceType}
              onChange={(event) =>
                setSpaceType(event.target.value as SpaceType | '')
              }
            >
              <option value="">All spaces</option>
              {spaceTypes.map((type) => (
                <option key={type.value} value={type.value}>
                  {type.label}
                </option>
              ))}
            </select>
          </label>
          <button
            className={styles.darkButton}
            type="submit"
            disabled={loading || finding}
          >
            {finding ? 'Searching…' : 'Search spaces'}
          </button>
        </form>
        <div className={styles.shortcuts}>
          <button
            type="button"
            onClick={() => {
              setCity('Bengaluru');
              setSpaceType('');
              resetBooking();
              void runSearch('Bengaluru', '', criteria);
            }}
          >
            Try Bengaluru
          </button>
          <button
            type="button"
            onClick={() => {
              setCity('');
              setSpaceType('');
              resetBooking();
              setCriteria(allTimes);
              void runSearch('', '');
            }}
          >
            Show all spaces
          </button>
        </div>
        {!finding && visible.length > 0 && (
          <MapResults
            spaces={visible}
            choose={(id) => {
              const a = visible.find((v) => v.id === id);
              if (a) choose(a);
            }}
            reference={reference}
            setReference={setReference}
          />
        )}
        {!finding &&
          match?.criteria.size &&
          spaces.some((p) => p.vehicleFit === 'Ask host') && (
            <div className={ui.soft} role="status">
              <strong>
                Vehicle size unknown ·{' '}
                {spaces.filter((p) => p.vehicleFit === 'Ask host').length}
              </strong>
              <small>
                These hosts haven’t specified capacity. We’ve excluded them from
                confirmed size matches.
              </small>
              <button
                type="button"
                onClick={() => {
                  const next = { ...criteria, size: '' };
                  setCriteria(next);
                  resetBooking();
                  void runSearch(city, spaceType, next);
                }}
              >
                Search all vehicle sizes
              </button>
            </div>
          )}
        {!finding &&
          match &&
          match.criteria === criteria &&
          Object.keys(match.alternatives).length > 0 && (
            <div className={ui.box}>
              <strong>
                Other starts on {match.criteria.date} · {match.criteria.length}{' '}
                minutes
              </strong>
              <div className={ui.row}>
                {spaces
                  .filter((p) => match.alternatives[p.id])
                  .map((p) => (
                    <button
                      key={p.id}
                      onClick={() => choose(p, match.alternatives[p.id])}
                    >
                      {p.name} · {match.alternatives[p.id]} IST
                    </button>
                  ))}
              </div>
            </div>
          )}
        {!finding &&
          match &&
          match.criteria === criteria &&
          Object.keys(match.later).length > 0 && (
            <div className={ui.box}>
              <b>Next matching days · {criteria.length} min</b>
              <small>
                Within the next week, using your arrival preferences. Pick a day
                to review it before booking.
              </small>
              <div className={ui.row}>
                {spaces
                  .filter((p) => match.later[p.id])
                  .map((p) => {
                    const next = match.later[p.id];
                    return (
                      <button
                        key={p.id}
                        onClick={() => choose(p, next.time, next.date)}
                      >
                        {p.name} · {dayLabel(next.date)} · {next.time} IST
                      </button>
                    );
                  })}
              </div>
            </div>
          )}
        <div className={styles.contentGrid}>
          <div className={styles.listColumn} aria-busy={finding}>
            {finding ? (
              <p role="status">Checking published spaces…</p>
            ) : failedSearch ? (
              <div className={styles.emptyState} role="alert">
                <h3>Couldn’t load spaces</h3>
                <button
                  className={styles.textButton}
                  onClick={() => void runSearch(city, spaceType, criteria)}
                >
                  Try again
                </button>
              </div>
            ) : visible.length ? (
              visible.map((space, i) => (
                <article
                  className={`${styles.spaceCard} ${selectedSpace?.id === space.id ? styles.selectedCard : ''}`}
                  key={space.id}
                >
                  {space.photo ? (
                    <div
                      className={ui.photo}
                      role="img"
                      aria-label={space.name + ' parking photo'}
                      style={{ backgroundImage: 'url(' + space.photo + ')' }}
                    />
                  ) : (
                    <div className={styles.spaceVisual}>
                      <span>
                        {space.spaceType === 'APARTMENT'
                          ? 'APT'
                          : space.spaceType === 'OFFICE'
                            ? 'OFF'
                            : 'P'}
                      </span>
                      <div className={styles.visualLines} />
                    </div>
                  )}
                  <div className={styles.spaceBody}>
                    <div className={styles.cardTopline}>
                      <span className={styles.tag}>{space.spaceType}</span>
                      <strong>
                        {formatMoney(space.hourlyRateMinor)}
                        <small>/hr</small>
                      </strong>
                    </div>
                    <h3>
                      {i + 1}. {space.name}
                    </h3>
                    <p>
                      {[space.publicArea, space.city]
                        .filter(Boolean)
                        .join(', ')}{' '}
                      ·{' '}
                      {space.vehicleFit === 'Ask host'
                        ? 'Vehicle fit unspecified'
                        : 'Up to ' + space.vehicleFit}
                    </p>
                    <p>
                      {space.bufferMinutes} min between cars · Entrance after
                      confirmation
                    </p>
                    {misplacedPin(space.city, space.area) && (
                      <p>
                        <strong>
                          Pin outside the listed city. Location unconfirmed.
                        </strong>
                      </p>
                    )}
                    {reference && !misplacedPin(space.city, space.area) && (
                      <p>
                        ≈ {km(reference, space.area).toFixed(1)} km
                        straight-line
                      </p>
                    )}
                    <Reviews
                      count={space.reviewCount}
                      id={space.id}
                      rating={space.rating}
                    />
                    <p>
                      {match?.criteria.date && (
                        <strong>
                          {match.criteria.time} IST ·{' '}
                          {formatMoney(
                            Math.ceil(
                              (space.hourlyRateMinor * match.criteria.length) /
                                60,
                            ),
                          )}{' '}
                          before offers
                        </strong>
                      )}
                    </p>
                    <button
                      className={styles.textButton}
                      onClick={() => choose(space)}
                    >
                      See availability <span>↗</span>
                    </button>
                  </div>
                </article>
              ))
            ) : (
              <div className={styles.emptyState} role="status">
                <span className={styles.emptyIcon}>⌖</span>
                <h3>No spaces match this search</h3>
                <Link href="/demo">Try the demo catalogue ↗</Link>
                <p>
                  {spaces.length
                    ? 'No listing fits all selected vehicle and time requirements. Clear the filters or try another date.'
                    : 'No published listing for this location and space type. Try another area or show all spaces. Demo locations are illustrative.'}
                </p>
              </div>
            )}
          </div>
          <aside id="booking" className={styles.bookingPanel}>
            {selectedSpace ? (
              <>
                <div className={styles.panelHeader}>
                  <div>
                    <p className={styles.eyebrow}>Selected space</p>
                    <h3>{selectedSpace.name}</h3>
                  </div>
                  <button
                    className={styles.closeButton}
                    onClick={resetBooking}
                    aria-label="Close"
                  >
                    ×
                  </button>
                </div>
                <p className={styles.muted}>
                  {selectedSpace.city} · IST · {selectedSpace.bufferMinutes} min
                  between cars
                </p>
                {misplacedPin(selectedSpace.city, selectedSpace.area) && (
                  <p role="alert" className={ui.soft}>
                    This pin is outside the listed city. Check with the host
                    before relying on this location.
                  </p>
                )}
                {availabilityError ? (
                  <p role="alert">{availabilityError}</p>
                ) : !availability ? (
                  <p role="status">Finding the next available time…</p>
                ) : (
                  <>
                    <label className={styles.field}>
                      <span>Date · IST</span>
                      <select
                        value={date}
                        disabled={!hasDates || loading}
                        onChange={(event) => {
                          const day = days.find(
                            (item) => item.date === event.target.value,
                          );
                          if (day?.slots.length) chooseSlot(day.slots[0]);
                        }}
                      >
                        {!date && <option value="">No available dates</option>}
                        {days.map((day) => (
                          <option
                            key={day.date}
                            disabled={!day.slots.length}
                            value={day.date}
                          >
                            {dayLabel(day.date)}
                            {day.slots.length
                              ? ' · Available'
                              : ' · Unavailable'}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className={styles.dateNav}>
                      <button
                        disabled={loading || firstDay <= today()}
                        onClick={() =>
                          loadAvailability(
                            selectedSpace,
                            shiftDate(firstDay, -pageDays) < today()
                              ? today()
                              : shiftDate(firstDay, -pageDays),
                          )
                        }
                      >
                        ← Earlier
                      </button>
                      <button
                        disabled={loading}
                        onClick={() =>
                          loadAvailability(
                            selectedSpace,
                            shiftDate(firstDay, pageDays),
                          )
                        }
                      >
                        Next 28 days →
                      </button>
                    </div>
                    {!hasDates ? (
                      <p role="status">
                        No stays of at least 10 minutes from{' '}
                        {dayLabel(firstDay)} through{' '}
                        {dayLabel(shiftDate(firstDay, pageDays - 1))}. Try later
                        dates or another space.
                      </p>
                    ) : (
                      <>
                        <div className={styles.intervals}>
                          <span className={styles.label}>
                            Available times · IST
                          </span>
                          {slots.map((interval) => (
                            <button
                              key={interval.start}
                              disabled={loading}
                              aria-pressed={slot === interval}
                              className={`${styles.interval} ${slot === interval ? styles.activeInterval : ''}`}
                              onClick={() => chooseSlot(interval)}
                            >
                              {formatTime(interval.start)} –{' '}
                              {formatTime(interval.end)}
                            </button>
                          ))}
                        </div>
                        <div className={styles.twoFields}>
                          <label className={styles.field}>
                            <span>Start (IST)</span>
                            <input
                              type="time"
                              disabled={loading}
                              value={startTime}
                              onChange={(event) => {
                                const time = event.target.value;
                                setStartTime(time);
                              }}
                            />
                          </label>
                          <label className={styles.field}>
                            <span>Duration</span>
                            <select
                              disabled={loading || !options.length}
                              value={fits ? duration : ''}
                              onChange={(event) =>
                                setDuration(Number(event.target.value))
                              }
                            >
                              {!fits && (
                                <option value="" disabled>
                                  {options.length
                                    ? 'Choose duration'
                                    : 'No fit'}
                                </option>
                              )}
                              {options.map((n) => (
                                <option key={n} value={n}>
                                  {n < 60
                                    ? n + ' minutes'
                                    : n === 60
                                      ? '1 hour'
                                      : n / 60 + ' hours'}
                                </option>
                              ))}
                            </select>
                          </label>
                        </div>
                        <p role="status" className={styles.muted}>
                          {fits
                            ? `Booking from ${formatTime(startAt)} to ${formatTime(endAt)} IST`
                            : options.length
                              ? `Your ${duration}-minute stay no longer fits. Choose a shorter stay or an earlier start.`
                              : !slots.length
                                ? 'No bookable times remain on this date. Choose another available date.'
                                : startAt && Date.parse(startAt) <= now
                                  ? 'That start time has passed. Select an available time above.'
                                  : 'Select a time above or enter a start with at least 10 minutes free.'}
                        </p>
                        <div className={ui.soft}>
                          <Flexibility value={criteria} change={setCriteria} />
                          <small>
                            Changing flexibility never moves your booking
                            automatically.
                          </small>
                        </div>
                        {suggestion && (
                          <div className={styles.suggestion}>
                            <p>
                              Flexible by {Math.abs(suggestion.shift)} min? Keep
                              your {duration}-minute stay and leave{' '}
                              {suggestion.recovered} more bookable minutes for
                              another driver.
                            </p>
                            <button
                              type="button"
                              disabled={loading}
                              onClick={() => setStartTime(suggestion.time)}
                            >
                              Use {suggestion.time} IST
                            </button>
                          </div>
                        )}
                        {fits && (
                          <div className={styles.bookingTotal}>
                            <span>Rate before offers</span>
                            <strong>
                              {formatMoney(
                                Math.ceil(
                                  (selectedSpace.hourlyRateMinor * duration) /
                                    60,
                                ),
                              )}
                            </strong>
                            <p className={styles.helpText}>
                              Save up to ₹50 on each of your first 10 bookings.
                            </p>
                          </div>
                        )}
                        {fits && <Terms start={startAt} />}
                        {token && user?.role === 'DRIVER' && fits ? (
                          <Quote
                            key={selectedSpace.id + startAt + endAt + user.id}
                            token={token}
                            spaceId={selectedSpace.id}
                            startAt={startAt}
                            endAt={endAt}
                            reserve={reserveSelected}
                            busy={loading}
                          />
                        ) : (
                          <button
                            className={styles.primaryButtonWide}
                            disabled={loading || !fits || !!user}
                            onClick={() => reserveSelected()}
                          >
                            {user?.role === 'HOST'
                              ? 'Use a driver account to reserve'
                              : user
                                ? 'Choose an available stay'
                                : 'Sign in to reserve'}
                          </button>
                        )}
                      </>
                    )}
                  </>
                )}
                {(availabilityError || availability) && (
                  <button
                    className={styles.refreshSlots}
                    disabled={loading}
                    onClick={() => loadAvailability(selectedSpace, firstDay)}
                  >
                    Refresh availability
                  </button>
                )}
              </>
            ) : (
              <div className={styles.placeholderPanel}>
                <span className={styles.panelIcon}>✦</span>
                <h3>Choose a space</h3>
                <p>
                  Select any listing to see live availability and book the exact
                  time you need.
                </p>
              </div>
            )}
          </aside>
        </div>
      </section>

      <section className={styles.accountSection} id="account">
        <div className={styles.accountIntro}>
          <p className={styles.eyebrow}>Your account</p>
          <h2>
            {user
              ? `Good to see you, ${user.displayName}.`
              : 'Keep your parking plans in one place.'}
          </h2>
          <p>
            {user
              ? `${user.role === 'HOST' ? 'Publish and manage your spaces.' : 'Your next reservation is only a few clicks away.'}`
              : 'Sign in to reserve a space, or create a host account to share an apartment or office spot.'}
          </p>
        </div>
        {!user ? (
          <form className={styles.accountCard} onSubmit={submitAuth}>
            <div className={styles.tabs}>
              <button
                type="button"
                className={authMode === 'login' ? styles.activeTab : ''}
                onClick={() => {
                  resetAuth();
                  setError('');
                }}
              >
                Sign in
              </button>
              <button
                type="button"
                className={authMode === 'register' ? styles.activeTab : ''}
                onClick={() => {
                  resetAuth();
                  setAuthMode('register');
                  setError('');
                }}
              >
                Create account
              </button>
            </div>
            {authMode === 'register' && (
              <>
                <label className={styles.field}>
                  <span>Name</span>
                  <input
                    required
                    value={authForm.displayName}
                    onChange={(event) =>
                      setAuthForm({
                        ...authForm,
                        displayName: event.target.value,
                      })
                    }
                    placeholder="Your name"
                  />
                </label>
                <label className={styles.field}>
                  <span>I am joining as</span>
                  <select
                    value={authRole}
                    onChange={(event) =>
                      setAuthRole(event.target.value as Role)
                    }
                  >
                    <option value="DRIVER">Driver</option>
                    <option value="HOST">Host</option>
                  </select>
                </label>
              </>
            )}
            <label className={styles.field}>
              <span>Email</span>
              <input
                required
                type="email"
                value={authForm.email}
                onChange={(event) =>
                  setAuthForm({ ...authForm, email: event.target.value })
                }
                placeholder="you@example.com"
              />
            </label>
            <label className={styles.field}>
              <span>Password</span>
              <input
                required
                minLength={authMode === 'register' ? 8 : 1}
                type="password"
                value={authForm.password}
                onChange={(event) =>
                  setAuthForm({ ...authForm, password: event.target.value })
                }
                placeholder="••••••••"
              />
            </label>
            <button
              className={styles.darkButton}
              disabled={loading}
              type="submit"
            >
              {loading
                ? 'Working…'
                : authMode === 'login'
                  ? 'Sign in'
                  : 'Create account'}
            </button>
          </form>
        ) : (
          <div className={styles.signedIn}>
            <span className={styles.avatar}>
              {user.displayName.slice(0, 1).toUpperCase()}
            </span>
            <div>
              <strong>{user.email}</strong>
              <p>{user.role} account</p>
            </div>
            <button
              className={styles.textButton}
              disabled={loading || connectLoading}
              onClick={signOut}
            >
              Sign out
            </button>
          </div>
        )}
      </section>

      {user && (
        <section className={styles.section} id="reservations">
          {token && user.role !== 'ADMIN' && (
            <HandoverDesk
              key={user.id}
              token={token}
              host={user.role === 'HOST'}
              account={user.id}
              find={(alert) => {
                let prefs = criteria;
                let missing = true;
                try {
                  const raw = sessionStorage.getItem(
                    'parking-pref-' + alert.id,
                  );
                  if (raw) {
                    prefs = JSON.parse(raw);
                    missing = false;
                  }
                } catch {}
                const backup = backupCriteria(alert, prefs);
                setCity(alert.city);
                setSpaceType('');
                setCriteria(backup);
                resetBooking();
                setMessage(
                  'Original stay · ' +
                    backup.date +
                    ' at ' +
                    backup.time +
                    ' IST for ' +
                    backup.length +
                    ' min. ' +
                    (missing
                      ? 'Check vehicle size and flexibility on this device. '
                      : '') +
                    (Date.parse(alert.start) <= Date.now()
                      ? 'The start has passed. Choose a new time. '
                      : '') +
                    'A replacement needs a separate reservation.',
                );
                void runSearch(alert.city, '', backup);
                window.location.hash = 'find';
              }}
            />
          )}
          <div className={styles.sectionHeading}>
            <div>
              <p className={styles.eyebrow}>Your bookings</p>
              <h2>Plans in one place</h2>
              <button
                className={styles.textButton}
                disabled={loading}
                onClick={() => token && void loadAccountData(token, user)}
              >
                Refresh bookings
              </button>
            </div>
            <p>
              See every booking, its payment state, and the refund you would
              receive if you cancel now.
            </p>
          </div>
          {reservations.length ? (
            <div className={styles.reservationList}>
              {reservations.map((reservation) => {
                const hold = reservation.status === 'HOLD';
                const expired =
                  hold &&
                  reservation.holdExpiresAt &&
                  Date.parse(reservation.holdExpiresAt) <= now;
                const pending = ['PROCESSING', 'SUCCEEDED'].includes(
                  reservation.paymentStatus ?? '',
                );
                return (
                  <article
                    className={styles.reservationCard}
                    key={reservation.id}
                  >
                    <div>
                      <span className={styles.tag}>
                        {expired ? 'EXPIRED' : reservation.status}
                      </span>
                      <h3>{reservation.spaceName ?? 'Parking space'}</h3>
                      {token && user?.role === 'DRIVER' && (
                        <VisitTools
                          id={reservation.id}
                          name={reservation.driverName}
                          token={token}
                          role={user.role}
                        />
                      )}
                      <p>
                        {reservation.city ?? 'Location pending'} ·{' '}
                        {new Date(reservation.startAt).toLocaleString('en-IN', {
                          timeZone: indiaZone,
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        })}{' '}
                        – {formatTime(reservation.endAt)} IST
                      </p>
                      <p className={styles.helpText}>
                        {reservation.isFreeBooking
                          ? 'Covered by your discount'
                          : `${reservation.paymentStatus || 'Unpaid'} · ${formatMoney(reservation.priceMinor, reservation.currencyCode)}`}
                      </p>
                    </div>
                    <div className={styles.reservationActions}>
                      {hold ? (
                        expired ? (
                          <span>Hold expired</span>
                        ) : pending ? (
                          <span>Awaiting confirmation</span>
                        ) : (
                          <>
                            {reservation.holdExpiresAt && (
                              <span>
                                Held until{' '}
                                {formatTime(reservation.holdExpiresAt)} IST
                              </span>
                            )}
                            <button
                              className={styles.outlineButton}
                              disabled={loading}
                              onClick={() => void resumeCheckout(reservation)}
                            >
                              Resume checkout
                            </button>
                          </>
                        )
                      ) : reservation.cancellationAllowed ? (
                        <>
                          <strong>
                            {reservation.cancellationRefundPercent}% refund
                          </strong>
                          <span className={styles.helpText}>
                            {formatMoney(
                              reservation.cancellationRefundAmountMinor ?? 0,
                              reservation.currencyCode,
                            )}{' '}
                            if cancelled now
                          </span>
                          <button
                            className={styles.outlineButton}
                            disabled={loading}
                            onClick={() => {
                              if (
                                window.confirm(
                                  'Cancel this booking and release the parking space?',
                                )
                              )
                                void cancelReservation(reservation);
                            }}
                          >
                            Cancel booking
                          </button>
                        </>
                      ) : (
                        <span className={styles.helpText}>
                          {reservation.status === 'CANCELLED'
                            ? `Refund ${formatMoney(reservation.cancellationRefundAmountMinor ?? 0, reservation.currencyCode)}`
                            : 'Cancellation unavailable'}
                        </span>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className={styles.emptyState} role="status">
              <span className={styles.emptyIcon}>⌖</span>
              <h3>No bookings yet</h3>
              <p>Your confirmed and held reservations will appear here.</p>
            </div>
          )}
        </section>
      )}

      {user && (user.role === 'HOST' || user.role === 'ADMIN') && (
        <section className={styles.section} id="host-activity">
          <div className={styles.sectionHeading}>
            <div>
              <p className={styles.eyebrow}>Host activity</p>
              <h2>Bookings and earnings</h2>
              <button
                className={styles.textButton}
                disabled={loading}
                onClick={() => {
                  if (token) {
                    void loadAccountData(token, user);
                    if (user.role === 'HOST') void loadConnectStatus(token);
                  }
                }}
              >
                Refresh earnings
              </button>
            </div>
            <p>
              After parking ends, verified hosts can request a transfer to their
              payment account. Sandbox transfers do not send real money.
            </p>
          </div>
          {hostEarnings && (
            <div className={styles.earningsGrid}>
              <div>
                <span>Gross booked</span>
                <strong>
                  {formatMoney(hostEarnings.summary.grossBookedMinor)}
                </strong>
              </div>
              <div>
                <span>Transferred to provider</span>
                <strong>{formatMoney(hostEarnings.summary.paidMinor)}</strong>
              </div>
              <div>
                <span>Awaiting release (gross)</span>
                <strong>
                  {formatMoney(hostEarnings.summary.awaitingReleaseMinor)}
                </strong>
              </div>
              <div>
                <span>Failed transfers</span>
                <strong>{formatMoney(hostEarnings.summary.failedMinor)}</strong>
              </div>
            </div>
          )}
          {hostEarnings && (
            <p className={styles.helpText}>
              Pending transfers {formatMoney(hostEarnings.summary.pendingMinor)}{' '}
              · Fees on transfer records{' '}
              {formatMoney(hostEarnings.summary.platformFeeMinor)}
            </p>
          )}
          {hostReservations.length ? (
            <div className={styles.reservationList}>
              {hostReservations.map((reservation) => {
                const completed = reservation.status === 'COMPLETED';
                const eligible =
                  completed ||
                  ['CONFIRMED', 'ACTIVE'].includes(reservation.status);
                const ended = now >= Date.parse(reservation.endAt);
                const payout = reservation.payoutStatus;
                const ready =
                  reservation.bookingProvider === 'cashfree_sandbox'
                    ? hostEarnings?.sandboxVendorReady
                    : connectStatus?.readyForTransfers;
                const canRelease =
                  eligible &&
                  ended &&
                  (!payout || reservation.payoutRetryable) &&
                  reservation.listPriceMinor > 0;
                return (
                  <article
                    className={styles.reservationCard}
                    key={`host-${reservation.id}`}
                  >
                    <div>
                      <span className={styles.tag}>{reservation.status}</span>
                      <h3>{reservation.spaceName ?? 'Parking space'}</h3>
                      {token && user?.role === 'HOST' && (
                        <VisitTools
                          recentGuard={recentGuard}
                          remember={rememberGuard}
                          id={reservation.id}
                          name={reservation.driverName}
                          token={token}
                          role={user.role}
                        />
                      )}
                      <small>
                        Gross {formatMoney(reservation.listPriceMinor)} ·
                        estimated fee{' '}
                        {formatMoney(
                          reservation.platformFeeMinor ??
                            Math.floor(reservation.listPriceMinor * 0.05),
                        )}
                      </small>
                      <p>
                        {reservation.driverName ??
                          reservation.driverEmail ??
                          'Driver'}{' '}
                        ·{' '}
                        {new Date(reservation.startAt).toLocaleString('en-IN', {
                          timeZone: indiaZone,
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        })}{' '}
                        IST
                      </p>
                      <p className={styles.helpText}>
                        Ends {formatTime(reservation.endAt)} IST ·{' '}
                        {reservation.isFreeBooking
                          ? 'Platform-funded'
                          : (reservation.paymentStatus ?? 'Unpaid')}
                      </p>
                      <p className={styles.helpText}>
                        {payout === 'PAID'
                          ? 'Transferred to provider'
                          : payout === 'FAILED'
                            ? reservation.payoutRetryable
                              ? 'Waiting for platform funds'
                              : 'Transfer failed or reversed · contact support'
                            : payout === 'PENDING'
                              ? 'Transfer pending'
                              : !eligible
                                ? 'No transfer due'
                                : !ended
                                  ? 'Available after parking ends'
                                  : !ready
                                    ? 'Waiting for payout setup'
                                    : 'Ready for release'}
                      </p>
                    </div>
                    <div className={styles.reservationActions}>
                      <strong>
                        {formatMoney(
                          reservation.payoutAmountMinor ??
                            (eligible
                              ? reservation.listPriceMinor -
                                (reservation.platformFeeMinor ?? 0)
                              : 0),
                          reservation.currencyCode,
                        )}
                      </strong>
                      <span className={styles.helpText}>
                        {payout ? 'Transfer amount' : 'Estimated earnings'}
                      </span>
                      {canRelease &&
                        (!ready ? (
                          <a href="#payouts">Set up payouts</a>
                        ) : (
                          <button
                            className={styles.outlineButton}
                            disabled={loading}
                            onClick={() => releaseHostBooking(reservation)}
                          >
                            {reservation.payoutRetryable
                              ? 'Retry transfer'
                              : 'Request transfer'}
                          </button>
                        ))}
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className={styles.emptyState} role="status">
              <span className={styles.emptyIcon}>◌</span>
              <h3>No host bookings yet</h3>
              <p>Reservations for your published spaces will appear here.</p>
            </div>
          )}
        </section>
      )}

      {!user && (
        <section className={styles.section}>
          <Earnings />
        </section>
      )}
      {user?.role === 'ADMIN' && token && <SupportQueue token={token} />}
      {user?.role === 'HOST' && (
        <section className={styles.section} id="host">
          <div className={styles.sectionHeading}>
            <div>
              <p className={styles.eyebrow}>For hosts</p>
              <h2>Share a space that sits idle</h2>
            </div>
            <p>
              Apartment and office spots can be available only during the hours
              you choose.
            </p>
          </div>
          {token && (
            <Bays
              key={hostVersion}
              token={token}
              onSaved={() => {
                setMessage('Calendar saved. Existing bookings are unchanged.');
                resetBooking();
                void runSearch(city, spaceType, criteria);
              }}
            />
          )}
          <form
            key={hostVersion}
            className={styles.hostForm}
            onSubmit={createHostSpace}
          >
            <div className={styles.formIntro}>
              <span className={styles.stepNumber}>01</span>
              <div>
                <h3>Create a listing</h3>
                <p>
                  The listing name and neighbourhood are public. Keep your
                  street address, codes and gate details out of public fields.
                </p>
              </div>
            </div>
            <div className={styles.formFields}>
              <label className={styles.field}>
                <span>Listing name</span>
                <input
                  required
                  value={hostForm.name}
                  onChange={(event) =>
                    setHostForm({ ...hostForm, name: event.target.value })
                  }
                  placeholder="Covered parking near Bandra"
                />
              </label>
              <label className={styles.field}>
                <span>Space type</span>
                <select
                  value={hostForm.spaceType}
                  onChange={(event) =>
                    setHostForm({
                      ...hostForm,
                      spaceType: event.target.value as SpaceType,
                    })
                  }
                >
                  {spaceTypes.map((type) => (
                    <option key={type.value} value={type.value}>
                      {type.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className={`${styles.field} ${styles.fullField}`}>
                <span>Private arrival instructions</span>
                <textarea
                  value={hostForm.description}
                  onChange={(event) =>
                    setHostForm({
                      ...hostForm,
                      description: event.target.value,
                    })
                  }
                  placeholder="Gate B, collect a visitor pass at reception"
                />
              </label>
              <label className={styles.field}>
                <span>Private street address</span>
                <input
                  required
                  value={hostForm.addressLine1}
                  onChange={(event) =>
                    setHostForm({
                      ...hostForm,
                      addressLine1: event.target.value,
                    })
                  }
                  placeholder="Street and number"
                />
              </label>
              <label className={styles.field}>
                <span>City</span>
                <input
                  required
                  value={hostForm.city}
                  onChange={(event) =>
                    setHostForm({ ...hostForm, city: event.target.value })
                  }
                  placeholder="Mumbai"
                />
              </label>
              <label className={styles.field}>
                <span>PIN code</span>
                <input
                  required
                  pattern="[1-9][0-9]{5}"
                  inputMode="numeric"
                  maxLength={6}
                  title="Enter a six-digit Indian PIN code"
                  value={hostForm.postalCode}
                  onChange={(event) =>
                    setHostForm({ ...hostForm, postalCode: event.target.value })
                  }
                  placeholder="400050"
                />
              </label>
              <label className={styles.field}>
                <span>Hourly rate (₹) · 5% commission</span>
                <input
                  required
                  placeholder="50"
                  min="0.01"
                  step="0.01"
                  type="number"
                  value={hostForm.hourlyRate}
                  onChange={(event) =>
                    setHostForm({ ...hostForm, hourlyRate: event.target.value })
                  }
                />
              </label>
              <div style={{ gridColumn: '1/-1' }}>
                <Earnings rate={hostForm.hourlyRate} />
                <PinPicker
                  lat={hostForm.latitude}
                  lng={hostForm.longitude}
                  pick={(latitude, longitude) =>
                    setHostForm((prev) => ({ ...prev, latitude, longitude }))
                  }
                />
              </div>
              <label className={styles.field}>
                <span>Parking latitude</span>
                <input
                  required
                  type="number"
                  step="any"
                  min="-90"
                  max="90"
                  placeholder="19.0596"
                  value={hostForm.latitude}
                  onChange={(event) =>
                    setHostForm({ ...hostForm, latitude: event.target.value })
                  }
                />
              </label>
              <label className={styles.field}>
                <span>Parking longitude</span>
                <input
                  required
                  type="number"
                  step="any"
                  min="-180"
                  max="180"
                  placeholder="72.8295"
                  value={hostForm.longitude}
                  onChange={(event) =>
                    setHostForm({ ...hostForm, longitude: event.target.value })
                  }
                />
              </label>
              <p className={styles.helpText}>
                Set a pin above or enter the exact coordinates here.
              </p>
            </div>
            <div className={styles.formIntro}>
              <span className={styles.stepNumber}>02</span>
              <div>
                <h3>Set recurring availability (IST)</h3>
                <p>We’ll show the free gaps inside this window.</p>
              </div>
            </div>
            <CalendarEditor value={schedule} change={setSchedule} />
            <button
              className={styles.primaryButtonWide}
              disabled={loading}
              type="submit"
            >
              {loading ? 'Publishing…' : 'Publish listing'}
            </button>
          </form>
        </section>
      )}

      {user?.role === 'HOST' && hostEarnings?.cashfreeSandbox && (
        <section className={styles.connectSection} id="payouts">
          <h2>Cashfree sandbox</h2>
          <p>
            {hostEarnings.sandboxVendorReady
              ? 'Test vendor mapped. Transfers use simulated funds.'
              : 'A ParkMate administrator must map a sandbox vendor to this host before test transfers.'}
          </p>
        </section>
      )}
      {user?.role === 'HOST' &&
        hostEarnings &&
        !hostEarnings.cashfreeSandbox && (
          <section className={styles.connectSection} id="payouts">
            <div className={styles.connectCard}>
              <div>
                <p className={styles.eyebrow}>Host payouts</p>
                <h2>Receive your earnings</h2>
                <p>
                  Stripe verifies your identity and payout details before
                  ParkMate can route booking proceeds to you.
                </p>
              </div>
              <div className={styles.connectState}>
                <span
                  className={`${styles.statusPill} ${connectStatus?.readyForTransfers ? styles.readyPill : ''}`}
                >
                  {connectStatus?.status === 'READY'
                    ? 'Ready for payouts'
                    : connectStatus?.status === 'PENDING'
                      ? 'Verification in progress'
                      : 'Setup required'}
                </span>
                <p>
                  {connectStatus?.readyForTransfers
                    ? 'Your account can receive transfers. Check Stripe for bank payout details.'
                    : connectStatus?.requirementsDue?.length
                      ? `${connectStatus.requirementsDue.length} verification item(s) still due.`
                      : 'Complete Stripe onboarding to unlock transfers and payouts.'}
                </p>
                <div className={styles.connectActions}>
                  <button
                    className={styles.primaryButton}
                    disabled={connectLoading}
                    onClick={startConnectOnboarding}
                  >
                    {connectLoading
                      ? 'Opening…'
                      : connectStatus?.readyForTransfers
                        ? 'Manage verification'
                        : connectStatus?.accountId
                          ? 'Continue verification'
                          : 'Start payout setup'}
                  </button>
                  {connectStatus?.accountId && (
                    <button
                      className={styles.outlineButton}
                      disabled={
                        connectLoading || !connectStatus.readyForTransfers
                      }
                      onClick={openConnectDashboard}
                    >
                      Open earnings dashboard
                    </button>
                  )}
                </div>
              </div>
            </div>
          </section>
        )}
      <section
        className={styles.problemSection}
        aria-labelledby="parking-problems-title"
      >
        <div className={styles.problemHeading}>
          <div>
            <p className={styles.eyebrow}>The parking problem</p>
            <h2 id="parking-problems-title">Does this sound familiar?</h2>
          </div>
          <p>
            From a quick coffee stop to a full workday, parking problems show up
            when you least need them.
          </p>
        </div>
        <div
          className={styles.problemRail}
          aria-label="Common parking problems"
        >
          {parkingProblems.map((problem, index) => (
            <article className={styles.problemSlide} key={problem}>
              <span className={styles.problemNumber}>
                {String(index + 1).padStart(2, '0')}
              </span>
              <h3>{problem}</h3>
              <span className={styles.problemArrow}>↗</span>
            </article>
          ))}
          <article className={`${styles.problemSlide} ${styles.solutionSlide}`}>
            <span className={styles.problemNumber}>✦</span>
            <p className={styles.eyebrow}>One simple solution</p>
            <h3>Every parking problem has a place at ParkMate.</h3>
            <a className={styles.solutionLink} href="#find">
              Find your space <span>↗</span>
            </a>
          </article>
        </div>
        <p className={styles.railHint}>
          Scroll to explore the problems <span>→</span>
        </p>
      </section>

      <footer className={styles.footer}>
        <a className={styles.brand} href="#top">
          <span className={styles.brandMark}>P</span>parkmate
        </a>
        <span>Make room for better arrivals.</span>
      </footer>
      {checkout && (
        <div className={styles.modalBackdrop}>
          <div className={styles.checkoutModal}>
            <div className={styles.panelHeader}>
              <div>
                <p className={styles.eyebrow}>Secure checkout</p>
                <h2>Finish your booking</h2>
                <p>
                  Parking {formatMoney(checkout.reservation.listPriceMinor)} ·
                  Discount {formatMoney(checkout.reservation.discountMinor)}
                </p>
              </div>
              <button
                className={styles.closeButton}
                onClick={() => {
                  setCheckout(null);
                  window.location.hash = 'reservations';
                  setMessage(
                    'Your hold is listed in My bookings until it expires.',
                  );
                }}
                aria-label="Close"
              >
                ×
              </button>
            </div>
            {checkout.payment.provider === 'cashfree_sandbox' &&
            checkout.payment.paymentSessionId ? (
              <div className={styles.paymentForm}>
                <p>Cashfree sandbox · Test payments only</p>
                <button
                  className={styles.primaryButton}
                  disabled={loading}
                  onClick={async () => {
                    setLoading(true);
                    try {
                      await openCashfree(checkout.payment.paymentSessionId!);
                    } catch (cause) {
                      setError(
                        cause instanceof Error
                          ? cause.message
                          : 'Could not start checkout',
                      );
                    } finally {
                      setLoading(false);
                    }
                  }}
                >
                  Pay {formatMoney(checkout.payment.amountMinor)} in sandbox
                </button>
              </div>
            ) : stripePromise && checkout.payment.clientSecret ? (
              <Elements
                stripe={stripePromise}
                options={{
                  clientSecret: checkout.payment.clientSecret,
                  appearance: {
                    theme: 'stripe',
                    variables: {
                      colorPrimary: '#255c48',
                      borderRadius: '10px',
                    },
                  },
                }}
              >
                <PaymentPanel
                  reservation={checkout.reservation}
                  payment={checkout.payment}
                  onComplete={(notice) => {
                    resetBooking();
                    setMessage(notice);
                    if (token && user) void loadAccountData(token, user);
                  }}
                />
              </Elements>
            ) : (
              <div className={styles.placeholderPanel}>
                <h3>Stripe publishable key is not configured</h3>
                <p>
                  Add NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY to the frontend
                  environment, then reload the page. Your reservation hold is
                  active while you do that.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
