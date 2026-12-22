import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowRight,
  Calendar,
  Check,
  ChevronDown,
  Clock3,
  CreditCard,
  Flame,
  Heart,
  HelpCircle,
  Home,
  KeyRound,
  Layers,
  MapPin,
  Menu,
  Moon,
  RefreshCw,
  Search,
  ShieldCheck,
  Sun,
  Truck,
  Utensils,
  Waypoints,
  X,
} from 'lucide-react';
import {
  createBooking,
  createRazorpayTestOrder,
  createSubscription,
  fetchBookingByToken,
  fetchMeta,
  fetchRouteQuote,
  fetchSlotAvailability,
  fetchSubscription,
} from './api';
import { LocationSearchInput } from './components/LocationSearchInput';
import { OpsDrawer } from './components/OpsDrawer';
import { RazorpayCheckoutModal } from './components/RazorpayCheckoutModal';
import { RouteMap } from './components/RouteMap';
import { SubscriptionDrawer } from './components/SubscriptionDrawer';
import { TrackingModal } from './components/TrackingModal';
import { DEFAULT_CITY, INDIA_STATES, type CityEntry, type StateEntry } from './data/indiaLocations';
import type {
  BookingDTO,
  BookingSession,
  DemoOtps,
  PlaceSuggestion,
  PricingBreakdown,
  RazorpayOrderDTO,
  Role,
  RouteInfo,
  SlotInfo,
  SubscriptionDTO,
} from './types';

const DEFAULT_SLOTS = [
  '11:00 AM – 11:30 AM',
  '11:30 AM – 12:00 PM',
  '12:00 PM – 12:30 PM',
  '12:30 PM – 1:00 PM',
  '1:00 PM – 1:30 PM',
];

const DEFAULT_RETURN_SLOTS = [
  '3:30 PM – 4:15 PM',
  '4:15 PM – 5:00 PM',
  '5:00 PM – 5:45 PM',
];

const DEFAULT_HUBS: PlaceSuggestion[] = [
  ...(DEFAULT_CITY.homes || []),
  ...(DEFAULT_CITY.campuses || []),
];

const STEPS: [string, string, string, typeof Heart][] = [
  ['01', 'Pin & book', 'Search real addresses or drag pins on the Bengaluru map.', Utensils],
  ['02', 'Batch & assign', 'Geohash corridors cluster lunches and assign the nearest rider.', Layers],
  ['03', 'OTP + sealed pickup', 'Pickup OTP, 250m geofence & tamper-evident seal verify handoff.', KeyRound],
  ['04', 'Live road tracking', 'SSE streams real route progress, ETA & thermal SLA to campus.', Heart],
];

const BENEFITS: [typeof Heart, string, string, string][] = [
  [Heart, 'For students', 'A taste of home, without missing class.', 'Live ETA · Thermal SLA'],
  [Home, 'For families', 'Send homemade food with confidence.', 'Dual OTP · Tamper-evident seal'],
  [Truck, 'For delivery partners', 'More meaningful, scheduled routes.', 'Geohash batching · Fair trips'],
  [Flame, 'For Swiggy', 'System-grade reliability at lunch scale.', 'FSM · Idempotency · Audit logs'],
];

const ARCHITECTURE_HIGHLIGHTS: [typeof Heart, string, string][] = [
  [Waypoints, 'OSRM Routing + Circuit Breaker', 'Real driving polylines cached server-side with Haversine fallback.'],
  [Layers, 'Dabbawala Geohash Batching', 'Clusters same-slot corridor trips into shared batches with savings.'],
  [ShieldCheck, 'Dual OTP + RBAC + Geofence', 'scrypt-hashed OTPs, capability tokens, phone masking & 250m checks.'],
  [Activity, 'SSE + Outbox + Idempotency', 'Real-time event streams, async job queue & safe retry keys.'],
];

function newIdempotencyKey(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `idem-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function getInitialDate(): string {
  return new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
}

const SESSION_STORAGE_KEY = 'tiffinSession';

export default function App() {
  const [dark, setDark] = useState(false);
  const [selectedCity, setSelectedCity] = useState<CityEntry>(DEFAULT_CITY);
  const [activeStateId, setActiveStateId] = useState<string>(INDIA_STATES[0].id);
  const [citySearch, setCitySearch] = useState('');
  const [cityMenuOpen, setCityMenuOpen] = useState(false);
  const cityPickerRef = useRef<HTMLDivElement>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [opsOpen, setOpsOpen] = useState(false);
  const [subDrawerOpen, setSubDrawerOpen] = useState(false);
  const [slots, setSlots] = useState<string[]>(DEFAULT_SLOTS);
  const [returnSlots, setReturnSlots] = useState<string[]>(DEFAULT_RETURN_SLOTS);
  const [slotInfo, setSlotInfo] = useState<SlotInfo[]>([]);
  const [toast, setToast] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [plan, setPlan] = useState('Weekly Tiffin');
  const [pickMode, setPickMode] = useState<'pickup' | 'drop' | null>(null);

  const [form, setForm] = useState({
    pickupAddress: DEFAULT_HUBS[0].label,
    pickupDetails: '',
    pickupName: '',
    pickupPhone: '',
    pickupLat: DEFAULT_HUBS[0].lat,
    pickupLng: DEFAULT_HUBS[0].lng,
    destinationName: DEFAULT_HUBS[3].name,
    dropAddress: DEFAULT_HUBS[3].label,
    recipientName: '',
    recipientPhone: '',
    dropLat: DEFAULT_HUBS[3].lat,
    dropLng: DEFAULT_HUBS[3].lng,
    date: getInitialDate(),
    slot: DEFAULT_SLOTS[2],
    count: 1,
    returnTiffin: false,
    returnSlot: DEFAULT_RETURN_SLOTS[0],
    instructions: '',
  });

  const [routeInfo, setRouteInfo] = useState<RouteInfo>({
    distanceKm: 6.0,
    durationMin: 22,
    polyline: [
      [DEFAULT_HUBS[0].lat, DEFAULT_HUBS[0].lng],
      [DEFAULT_HUBS[3].lat, DEFAULT_HUBS[3].lng],
    ],
    source: 'fallback',
    cached: false,
  });
  const [pricing, setPricing] = useState<PricingBreakdown>({
    baseFee: 35,
    distanceFee: 48,
    extraTiffinFee: 0,
    surgeFee: 0,
    batchDiscount: 0,
    total: 83,
  });
  const [routeLoading, setRouteLoading] = useState(false);

  const [session, setSession] = useState<BookingSession | null>(() => {
    try {
      const saved = localStorage.getItem(SESSION_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as BookingSession) : null;
    } catch {
      return null;
    }
  });
  const [booking, setBooking] = useState<BookingDTO | null>(null);
  const [demoOtps, setDemoOtps] = useState<DemoOtps | null>(null);
  const [view, setView] = useState<'book' | 'track'>('book');
  const [subToken, setSubToken] = useState<string>(() => localStorage.getItem('tiffinSubToken') || '');
  const [subscription, setSubscription] = useState<SubscriptionDTO | null>(null);
  const [rzpOrder, setRzpOrder] = useState<RazorpayOrderDTO | null>(null);
  const [rzpMode, setRzpMode] = useState<'booking' | 'Weekly Tiffin' | 'Monthly Tiffin' | null>(null);
  const idempotencyKeyRef = useRef<string>(newIdempotencyKey());
  const toastTimerRef = useRef<number | null>(null);

  const notify = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(''), 3200);
  }, []);

  // Theme init & persist (only theme preference, no PII)
  useEffect(() => {
    const saved = localStorage.getItem('tiffinTheme');
    setDark(saved ? saved === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    localStorage.setItem('tiffinTheme', dark ? 'dark' : 'light');
  }, [dark]);

  // Persist ONLY minimal capability-token session (NO addresses or phones in localStorage!)
  useEffect(() => {
    if (session) {
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    } else {
      localStorage.removeItem(SESSION_STORAGE_KEY);
    }
  }, [session]);

  // Load metadata (slots & return slots)
  useEffect(() => {
    fetchMeta()
      .then((meta) => {
        if (meta.slots?.length) setSlots(meta.slots);
        if (meta.returnSlots?.length) setReturnSlots(meta.returnSlots);
      })
      .catch(() => {
        // Keep local defaults gracefully
      });
  }, []);

  // Restore saved subscription if token exists
  useEffect(() => {
    if (!subToken) return;
    localStorage.setItem('tiffinSubToken', subToken);
    fetchSubscription(subToken)
      .then((res) => setSubscription(res.subscription))
      .catch(() => {
        setSubToken('');
        localStorage.removeItem('tiffinSubToken');
      });
  }, [subToken]);

  // Handle shared read-only tracking deep link: ?track=<recipientToken>
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sharedToken = params.get('track');
    if (sharedToken) {
      fetchBookingByToken(sharedToken)
        .then((res) => {
          const sharedSession: BookingSession = {
            orderCode: res.booking.orderCode,
            tokens: { recipientToken: sharedToken },
            activeRole: 'recipient',
          };
          setSession(sharedSession);
          setBooking(res.booking);
          setDemoOtps(null);
          setView('track');
          notify(`Opened live tracking for ${res.booking.orderCode}`);
        })
        .catch(() => {
          notify('Tracking link is invalid or expired.');
        });
      return;
    }

    // Restore active session booking if tokens exist
    if (session) {
      const token =
        session.activeRole === 'sender'
          ? session.tokens.senderToken
          : session.activeRole === 'recipient'
            ? session.tokens.recipientToken
            : session.tokens.partnerToken;
      if (token) {
        fetchBookingByToken(token)
          .then((res) => setBooking(res.booking))
          .catch(() => {
            setSession(null);
            setBooking(null);
          });
      }
    }
  }, []);

  // Live route polyline & server-side fare quote
  useEffect(() => {
    let active = true;
    setRouteLoading(true);
    fetchRouteQuote({
      pickupLat: form.pickupLat,
      pickupLng: form.pickupLng,
      dropLat: form.dropLat,
      dropLng: form.dropLng,
      count: form.count,
      slot: form.slot,
      returnTiffin: form.returnTiffin,
    })
      .then((res) => {
        if (!active) return;
        setRouteInfo(res.route);
        setPricing(res.pricing);
      })
      .catch(() => {
        // Keep previous estimate if offline
      })
      .finally(() => {
        if (active) setRouteLoading(false);
      });
    return () => {
      active = false;
    };
  }, [form.pickupLat, form.pickupLng, form.dropLat, form.dropLng, form.count, form.slot, form.returnTiffin]);

  // Live slot capacity for selected date + pickup geohash zone
  useEffect(() => {
    let active = true;
    fetchSlotAvailability(form.date, form.pickupLat, form.pickupLng)
      .then((res) => {
        if (active) setSlotInfo(res.slots);
      })
      .catch(() => {
        // Non-fatal
      });
    return () => {
      active = false;
    };
  }, [form.date, form.pickupLat, form.pickupLng, booking?.orderCode]);

  const homePresets = useMemo(() => selectedCity.homes || [], [selectedCity]);
  const campusPresets = useMemo(() => selectedCity.campuses || [], [selectedCity]);
  const singleDeliveryBase = useMemo(() => pricing.baseFee + pricing.distanceFee, [pricing.baseFee, pricing.distanceFee]);

  const activeState: StateEntry = useMemo(
    () => INDIA_STATES.find((s) => s.id === activeStateId) || INDIA_STATES[0],
    [activeStateId]
  );

  const filteredStates = useMemo(() => {
    const q = citySearch.trim().toLowerCase();
    if (!q) return INDIA_STATES;
    return INDIA_STATES.filter(
      (s) =>
        s.state.toLowerCase().includes(q) ||
        s.cities.some((c) => c.city.toLowerCase().includes(q))
    );
  }, [citySearch]);

  const filteredCities = useMemo(() => {
    const q = citySearch.trim().toLowerCase();
    if (!q) return activeState.cities;
    const allMatches = INDIA_STATES.flatMap((s) => s.cities).filter(
      (c) => c.city.toLowerCase().includes(q) || c.state.toLowerCase().includes(q)
    );
    return allMatches.length ? allMatches : activeState.cities;
  }, [activeState, citySearch]);

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (cityPickerRef.current && !cityPickerRef.current.contains(e.target as Node)) {
        setCityMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  function handleSelectCity(city: CityEntry) {
    setSelectedCity(city);
    const matchedState = INDIA_STATES.find((s) => s.state === city.state);
    if (matchedState) setActiveStateId(matchedState.id);
    setCityMenuOpen(false);
    setCitySearch('');
    const defaultHome = city.homes?.[0];
    const defaultCampus = city.campuses?.[0];
    if (defaultHome && defaultCampus) {
      setForm((prev) => ({
        ...prev,
        pickupAddress: defaultHome.label,
        pickupLat: defaultHome.lat,
        pickupLng: defaultHome.lng,
        destinationName: defaultCampus.name,
        dropAddress: defaultCampus.label,
        dropLat: defaultCampus.lat,
        dropLng: defaultCampus.lng,
      }));
    }
    idempotencyKeyRef.current = newIdempotencyKey();
    notify(`Switched to ${city.city}, ${city.state}`);
  }

  function updateField<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
    idempotencyKeyRef.current = newIdempotencyKey();
  }

  function validateBookingForm(): { pDigits: string; rDigits: string } | null {
    setError('');
    const requiredText: [string, string][] = [
      [form.pickupAddress, 'Home pickup address'],
      [form.pickupName, 'Sender name'],
      [form.pickupPhone, 'Sender phone'],
      [form.destinationName, 'College / office / hostel'],
      [form.dropAddress, 'Destination address'],
      [form.recipientName, 'Recipient name'],
      [form.recipientPhone, 'Recipient phone'],
      [form.date, 'Delivery date'],
    ];
    const missing = requiredText.find(([val]) => !String(val).trim());
    if (missing) {
      setError(`Please fill in ${missing[1]}.`);
      return null;
    }
    if (form.pickupAddress.trim().toLowerCase() === form.dropAddress.trim().toLowerCase()) {
      setError('Pickup and destination addresses must be different.');
      return null;
    }
    const pDigits = form.pickupPhone.replace(/\D/g, '');
    const rDigits = form.recipientPhone.replace(/\D/g, '');
    if (!/^[6-9]\d{9}$/.test(pDigits) || !/^[6-9]\d{9}$/.test(rDigits)) {
      setError('Enter valid 10-digit Indian mobile numbers starting with 6–9.');
      return null;
    }
    return { pDigits, rDigits };
  }

  async function finalizeBooking(payment?: {
    orderId: string;
    paymentId: string;
    signature: string;
  }) {
    const validated = validateBookingForm();
    if (!validated) return;
    setSubmitting(true);
    try {
      const res = await createBooking(
        {
          ...form,
          pickupPhone: validated.pDigits,
          recipientPhone: validated.rDigits,
          count: Number(form.count),
          ...(payment
            ? {
                razorpayOrderId: payment.orderId,
                razorpayPaymentId: payment.paymentId,
                razorpaySignature: payment.signature,
              }
            : {}),
        },
        idempotencyKeyRef.current
      );

      const newSession: BookingSession = {
        orderCode: res.booking.orderCode,
        tokens: res.tokens,
        activeRole: 'sender',
      };
      setSession(newSession);
      setBooking(res.booking);
      setDemoOtps(res.demoOtps);
      setView('track');
      idempotencyKeyRef.current = newIdempotencyKey();
      notify(
        res.idempotentReplay
          ? `Returned existing booking ${res.booking.orderCode} (idempotent replay).`
          : `Confirmed ${res.booking.orderCode} · Batch ${res.batch.batchCode.slice(0, 18)}…`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create booking. Please retry.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    await finalizeBooking();
  }

  async function handleStartRazorpayBooking() {
    const validated = validateBookingForm();
    if (!validated) return;
    setSubmitting(true);
    try {
      const order = await createRazorpayTestOrder({
        pickupLat: form.pickupLat,
        pickupLng: form.pickupLng,
        dropLat: form.dropLat,
        dropLng: form.dropLng,
        count: Number(form.count),
        slot: form.slot,
        returnTiffin: form.returnTiffin,
      });
      setRzpMode('booking');
      setRzpOrder(order);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start Razorpay test checkout.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStartSubscriptionPlan(planName: 'Weekly Tiffin' | 'Monthly Tiffin') {
    setPlan(planName);
    const validated = validateBookingForm();
    if (!validated) {
      document.getElementById('book')?.scrollIntoView({ behavior: 'smooth' });
      notify('Fill in Sender & Recipient details above first, then click Subscribe.');
      return;
    }
    setSubmitting(true);
    try {
      const order = await createRazorpayTestOrder({
        pickupLat: form.pickupLat,
        pickupLng: form.pickupLng,
        dropLat: form.dropLat,
        dropLng: form.dropLng,
        count: Number(form.count),
        slot: form.slot,
        returnTiffin: form.returnTiffin,
        planName,
      });
      setRzpMode(planName);
      setRzpOrder(order);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create subscription order.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRazorpaySuccess(payment: {
    orderId: string;
    paymentId: string;
    signature: string;
  }) {
    const mode = rzpMode;
    setRzpOrder(null);
    setRzpMode(null);

    if (mode === 'booking') {
      await finalizeBooking(payment);
      return;
    }
    if (mode === 'Weekly Tiffin' || mode === 'Monthly Tiffin') {
      const validated = validateBookingForm();
      if (!validated) return;
      setSubmitting(true);
      try {
        const res = await createSubscription({
          planName: mode,
          pickupAddress: form.pickupAddress,
          pickupDetails: form.pickupDetails,
          pickupName: form.pickupName,
          pickupPhone: validated.pDigits,
          pickupLat: form.pickupLat,
          pickupLng: form.pickupLng,
          dropAddress: form.dropAddress,
          destinationName: form.destinationName,
          recipientName: form.recipientName,
          recipientPhone: validated.rDigits,
          dropLat: form.dropLat,
          dropLng: form.dropLng,
          startDate: form.date,
          slot: form.slot,
          count: Number(form.count),
          returnTiffin: form.returnTiffin,
          returnSlot: form.returnSlot,
          razorpayOrderId: payment.orderId,
          razorpayPaymentId: payment.paymentId,
          razorpaySignature: payment.signature,
        });
        setSubToken(res.token);
        setSubscription(res.subscription);
        setSubDrawerOpen(true);
        notify(`${mode} activated (${res.subscription.subCode})!`);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Subscription activation failed.');
      } finally {
        setSubmitting(false);
      }
    }
  }

  function handleRoleSwitch(role: Role) {
    setSession((prev) => (prev ? { ...prev, activeRole: role } : null));
  }

  function handleCancelAndReset() {
    setSession(null);
    setBooking(null);
    setDemoOtps(null);
    setView('book');
  }

  const slotLookup = new Map(slotInfo.map((s) => [s.slot, s]));

  return (
    <main>
      <header className="nav">
        <a className="brand" href="#top">
          <span className="brandmark">s</span>
          <span>
            swiggy<span className="orange">tiffin</span>
          </span>
        </a>
        <div className="city-picker-wrap" ref={cityPickerRef}>
          <button
            type="button"
            className="location"
            aria-expanded={cityMenuOpen}
            onClick={() => setCityMenuOpen((o) => !o)}
          >
            <MapPin size={16} />
            <span>
              {selectedCity.city}
              <small className="city-state">, {selectedCity.state}</small>
            </span>
            <ChevronDown size={14} />
          </button>
          {cityMenuOpen && (
            <div className="city-dropdown city-mega" role="menu">
              <div className="city-search-row">
                <Search size={13} />
                <input
                  value={citySearch}
                  onChange={(e) => setCitySearch(e.target.value)}
                  placeholder="Search any of 29 states or cities…"
                  autoFocus
                />
              </div>
              <div className="city-columns">
                <div className="state-list">
                  <small className="col-label">STATES ({INDIA_STATES.length})</small>
                  {filteredStates.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      className={activeState.id === s.id ? 'active' : ''}
                      onClick={() => setActiveStateId(s.id)}
                    >
                      <span>{s.state}</span>
                      <em>{s.cities.length}</em>
                    </button>
                  ))}
                </div>
                <div className="cities-list">
                  <small className="col-label">
                    {citySearch.trim() ? 'MATCHING CITIES' : `CITIES IN ${activeState.state.toUpperCase()}`}
                  </small>
                  {filteredCities.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      role="menuitem"
                      className={selectedCity.id === c.id ? 'active' : ''}
                      onClick={() => handleSelectCity(c)}
                    >
                      <b>{c.city}</b>
                      <small>{c.state}</small>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
        <nav>
          <a href="#book">Order</a>
          <a href="#plans">Dining</a>
          <a className="active" href="#top">
            Tiffin
          </a>
        </nav>
        <div className="navright">
          {booking && (
            <button className="track-chip" onClick={() => setView('track')}>
              <span className="live-dot" />
              {booking.orderCode}
            </button>
          )}
          <button
            className="ops-chip"
            aria-label="Open tiffin subscriptions"
            onClick={() => setSubDrawerOpen(true)}
          >
            <Calendar size={14} />
            <span>{subscription ? `${subscription.remainingCredits} meals` : 'Plan'}</span>
          </button>
          <button
            className="ops-chip"
            aria-label="Open live ops console"
            onClick={() => setOpsOpen(true)}
          >
            <Activity size={14} />
            <span>Ops</span>
          </button>
          <button
            className="iconbtn"
            aria-label="Search pickup address"
            onClick={() => document.getElementById('book')?.scrollIntoView({ behavior: 'smooth' })}
          >
            <Search />
          </button>
          <a href="#help" className="help">
            <HelpCircle size={18} /> Help
          </a>
          <button
            className="iconbtn"
            aria-label="Toggle theme"
            onClick={() => setDark((d) => !d)}
          >
            {dark ? <Sun /> : <Moon />}
          </button>
          <button
            className="hamb"
            aria-label="Toggle menu"
            onClick={() => setMobileMenuOpen((o) => !o)}
          >
            {mobileMenuOpen ? <X /> : <Menu />}
          </button>
        </div>
      </header>

      {mobileMenuOpen && (
        <div className="mobile-drawer">
          <a href="#book" onClick={() => setMobileMenuOpen(false)}>
            Send a tiffin
          </a>
          <a href="#how" onClick={() => setMobileMenuOpen(false)}>
            How it works
          </a>
          <a href="#architecture" onClick={() => setMobileMenuOpen(false)}>
            System design & security
          </a>
          <a href="#plans" onClick={() => setMobileMenuOpen(false)}>
            Sample plans
          </a>
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              setOpsOpen(true);
            }}
          >
            Open Live Ops Console
          </button>
          {booking && (
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setView('track');
              }}
            >
              Track {booking.orderCode}
            </button>
          )}
        </div>
      )}

      <section className="hero wrap" id="top">
        <div className="herotext">
          <div className="eyebrow">
            <span /> A LITTLE BIT OF HOME, RIGHT ON TIME
          </div>
          <h1>
            Your home-cooked
            <br />
            meals, <em>delivered</em>
            <br />
            to your campus.
          </h1>
          <p>
            Missing ghar ka khana? Schedule homemade food from home to your college, hostel or
            desk — backed by real road routing, geohash batching, dual OTP handoff, and live SSE
            tracking.
          </p>
          <div className="heroactions">
            <a className="primary" href="#book">
              Send a tiffin <ArrowRight size={18} />
            </a>
            <button type="button" className="secondary secondary-btn" onClick={() => setOpsOpen(true)}>
              <Activity size={16} /> Live Ops Console
            </button>
          </div>
          <div className="trust">
            <div className="avatars">
              <i>R</i>
              <i>A</i>
              <i>M</i>
            </div>
            <span>
              <b>Loved by 2,400+ families (concept metric)</b>
              <small>Real Leaflet + OSRM map · Zero API keys required</small>
            </span>
          </div>
        </div>

        <div className="heroart">
          <div className="sunwash" />
          <div className="route-label label-home">
            <span>
              <Home />
            </span>
            <b>Made with love</b>
            <small>Home kitchen · Indiranagar</small>
          </div>
          <svg className="routecurve" viewBox="0 0 500 260" fill="none">
            <path
              d="M32 205C120 15 343 11 467 116"
              stroke="#FC8019"
              strokeWidth="2"
              strokeDasharray="6 8"
            />
            <circle cx="32" cy="205" r="5" fill="#FC8019" />
            <circle cx="467" cy="116" r="5" fill="#FC8019" />
          </svg>
          <div className="foodbox">
            <div className="boxlid">
              <span>GHAR KA KHANA</span>
              <Heart size={15} />
            </div>
            <div className="thali">
              <div className="curry" />
              <div className="rice" />
              <div className="roti" />
              <div className="sabzi" />
            </div>
            <div className="boxbase">
              <span>
                sealed & OTP verified <b>♥</b>
              </span>
            </div>
          </div>
          <div className="partner">
            <div className="partnerface">🛵</div>
            <span>
              <b>Live road tracking</b>
              <small>SSE + OSRM polyline</small>
            </span>
            <span className="live">LIVE</span>
          </div>
          <div className="route-label label-dest">
            <span>
              <MapPin />
            </span>
            <b>Your campus</b>
            <small>250 m geofenced drop</small>
          </div>
          <div className="spark s1">✳</div>
          <div className="spark s2">✦</div>
          <div className="floating">
            ⌁ <b>Thermal SLA: 60 min</b>
          </div>
        </div>
      </section>

      <section className="proof wrap">
        <div>
          <strong>01</strong>
          <span>
            Real road maps
            <small>Leaflet + CARTO + OSRM routing</small>
          </span>
        </div>
        <div>
          <strong>02</strong>
          <span>
            Geohash batching
            <small>Dabbawala corridor clustering</small>
          </span>
        </div>
        <div>
          <strong>03</strong>
          <span>
            Zero-trust handoff
            <small>Dual scrypt OTP + seal + geofence</small>
          </span>
        </div>
        <div>
          <strong>04</strong>
          <span>
            Live SSE + FSM
            <small>Strict states & immutable audit log</small>
          </span>
        </div>
      </section>

      <section className="booking section" id="book">
        <div className="wrap">
          <div className="sectionhead">
            <div>
              <span className="eyebrow">REAL ROUTE PICKER & SECURE BOOKING</span>
              <h2>
                Send a little love.
                <br />
                <em>We’ll route it for real.</em>
              </h2>
            </div>
            <p>
              Search addresses, drag the Home/Campus pins, or click on the map.
              <br />
              Distance & fare are computed strictly by the server.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="formgrid">
            {/* Pickup Card */}
            <div className="address-card pickup">
              <div className="cardhead">
                <span className="stepnum">01</span>
                <span className="pin green">
                  <Home size={19} />
                </span>
                <div>
                  <b>Pickup from home</b>
                  <small>Pin: {form.pickupLat.toFixed(4)}, {form.pickupLng.toFixed(4)}</small>
                </div>
                <span className="required">SENDER</span>
              </div>
              <div className="fields">
                <LocationSearchInput
                  label="Home address"
                  value={form.pickupAddress}
                  placeholder="Search area or street"
                  presets={homePresets}
                  biasLat={selectedCity.lat}
                  biasLng={selectedCity.lng}
                  onChange={(v) => updateField('pickupAddress', v)}
                  onSelectPlace={(p) =>
                    setForm((f) => ({
                      ...f,
                      pickupAddress: p.label,
                      pickupLat: p.lat,
                      pickupLng: p.lng,
                    }))
                  }
                />
                <label className="field">
                  <span>House / flat & landmark</span>
                  <input
                    value={form.pickupDetails}
                    placeholder="Optional: Flat 3B, near Metro"
                    onChange={(e) => updateField('pickupDetails', e.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Sender name *</span>
                  <input
                    required
                    value={form.pickupName}
                    placeholder="e.g. Sunita Sharma"
                    onChange={(e) => updateField('pickupName', e.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Sender phone *</span>
                  <input
                    required
                    type="tel"
                    inputMode="numeric"
                    value={form.pickupPhone}
                    placeholder="10-digit mobile (e.g. 9876543210)"
                    onChange={(e) => updateField('pickupPhone', e.target.value)}
                  />
                </label>
              </div>
              <div className="preset-row">
                {homePresets.slice(0, 3).map((h) => (
                  <button
                    key={h.name}
                    type="button"
                    onClick={() =>
                      setForm((f) => ({
                        ...f,
                        pickupAddress: h.label,
                        pickupLat: h.lat,
                        pickupLng: h.lng,
                      }))
                    }
                  >
                    {h.name.split(' ')[0]}
                  </button>
                ))}
              </div>
              <div className="route-down">
                <ArrowDown size={15} />
              </div>
            </div>

            {/* Destination Card */}
            <div className="address-card destination">
              <div className="cardhead">
                <span className="stepnum">02</span>
                <span className="pin orangebg">
                  <MapPin size={19} />
                </span>
                <div>
                  <b>Deliver to</b>
                  <small>Pin: {form.dropLat.toFixed(4)}, {form.dropLng.toFixed(4)}</small>
                </div>
                <span className="required">RECIPIENT</span>
              </div>
              <div className="fields">
                <label className="field">
                  <span>College / office / hostel *</span>
                  <input
                    required
                    value={form.destinationName}
                    placeholder="e.g. Christ University, Block B"
                    onChange={(e) => updateField('destinationName', e.target.value)}
                  />
                </label>
                <LocationSearchInput
                  label="Full destination address"
                  value={form.dropAddress}
                  placeholder="Search campus or tech park"
                  presets={campusPresets}
                  biasLat={selectedCity.lat}
                  biasLng={selectedCity.lng}
                  onChange={(v) => updateField('dropAddress', v)}
                  onSelectPlace={(p) =>
                    setForm((f) => ({
                      ...f,
                      destinationName: p.name,
                      dropAddress: p.label,
                      dropLat: p.lat,
                      dropLng: p.lng,
                    }))
                  }
                />
                <label className="field">
                  <span>Recipient name *</span>
                  <input
                    required
                    value={form.recipientName}
                    placeholder="Who’s waiting for lunch?"
                    onChange={(e) => updateField('recipientName', e.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Recipient phone *</span>
                  <input
                    required
                    type="tel"
                    inputMode="numeric"
                    value={form.recipientPhone}
                    placeholder="10-digit mobile (e.g. 9876543211)"
                    onChange={(e) => updateField('recipientPhone', e.target.value)}
                  />
                </label>
              </div>
              <div className="preset-row">
                {campusPresets.slice(0, 3).map((c) => (
                  <button
                    key={c.name}
                    type="button"
                    onClick={() =>
                      setForm((f) => ({
                        ...f,
                        destinationName: c.name,
                        dropAddress: c.label,
                        dropLat: c.lat,
                        dropLng: c.lng,
                      }))
                    }
                  >
                    {c.name.split(' ')[0]}
                  </button>
                ))}
              </div>
            </div>

            {/* Interactive Real Map Picker (Full Width) */}
            <div className="map-picker-card">
              <div className="map-picker-head">
                <div>
                  <b>Interactive route preview</b>
                  <small>
                    Drag the green <b>H</b> or orange <b>C</b> pin — or choose pick mode and click
                    the map.
                  </small>
                </div>
                <div className="map-mode-pills">
                  <button
                    type="button"
                    className={pickMode === 'pickup' ? 'active green' : ''}
                    onClick={() => setPickMode((m) => (m === 'pickup' ? null : 'pickup'))}
                  >
                    <Home size={12} /> Set Home pin
                  </button>
                  <button
                    type="button"
                    className={pickMode === 'drop' ? 'active orange' : ''}
                    onClick={() => setPickMode((m) => (m === 'drop' ? null : 'drop'))}
                  >
                    <MapPin size={12} /> Set Campus pin
                  </button>
                  <span className={`route-source-badge ${routeInfo.source}`}>
                    {routeLoading
                      ? 'Routing…'
                      : routeInfo.source === 'osrm'
                        ? routeInfo.cached
                          ? 'OSRM · Cached'
                          : 'OSRM Live'
                        : 'Haversine Fallback'}
                  </span>
                </div>
              </div>
              <RouteMap
                pickup={[form.pickupLat, form.pickupLng]}
                drop={[form.dropLat, form.dropLng]}
                polyline={routeInfo.polyline}
                dark={dark}
                height={300}
                draggablePins
                pickMode={pickMode}
                onPickupChange={(lat, lng) => {
                  setForm((f) => ({ ...f, pickupLat: lat, pickupLng: lng }));
                  setPickMode(null);
                  idempotencyKeyRef.current = newIdempotencyKey();
                }}
                onDropChange={(lat, lng) => {
                  setForm((f) => ({ ...f, dropLat: lat, dropLng: lng }));
                  setPickMode(null);
                  idempotencyKeyRef.current = newIdempotencyKey();
                }}
                labelPickup="Drag to adjust Home pickup"
                labelDrop="Drag to adjust Campus drop"
              />
            </div>

            {/* Delivery Plan Card */}
            <div className="delivery-card">
              <div className="cardhead">
                <span className="stepnum">03</span>
                <span className="pin pale">
                  <Clock3 size={19} />
                </span>
                <div>
                  <b>Plan the delivery</b>
                  <small>Bounded lunch slot inventory per zone</small>
                </div>
              </div>
              <div className="deliveryfields">
                <label className="field">
                  <span>Delivery date *</span>
                  <input
                    required
                    type="date"
                    value={form.date}
                    onChange={(e) => updateField('date', e.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Preferred time slot *</span>
                  <select
                    value={form.slot}
                    onChange={(e) => updateField('slot', e.target.value)}
                  >
                    {slots.map((s) => {
                      const info = slotLookup.get(s);
                      const suffix = info ? ` (${info.remaining} left)` : '';
                      return (
                        <option key={s} value={s} disabled={info?.status === 'full'}>
                          {s}
                          {suffix}
                        </option>
                      );
                    })}
                  </select>
                </label>
                <label className="field">
                  <span>Number of tiffins *</span>
                  <select
                    value={form.count}
                    onChange={(e) => updateField('count', Number(e.target.value))}
                  >
                    {[1, 2, 3, 4, 5].map((n) => (
                      <option key={n} value={n}>
                        {n} {n === 1 ? 'tiffin' : 'tiffins'}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>Delivery instructions</span>
                  <input
                    value={form.instructions}
                    onChange={(e) => updateField('instructions', e.target.value)}
                    placeholder="Optional: Gate, floor, or a note"
                  />
                </label>
              </div>
              <div className="return-dabba-box">
                <label className="return-toggle">
                  <input
                    type="checkbox"
                    checked={form.returnTiffin}
                    onChange={(e) => updateField('returnTiffin', e.target.checked)}
                  />
                  <div>
                    <b>
                      <RefreshCw size={13} /> Empty Dabba Return Trip (+₹18)
                    </b>
                    <small>Pick up the empty steel tiffin from campus & return home</small>
                  </div>
                </label>
                {form.returnTiffin && (
                  <label className="field return-slot-field">
                    <span>Return pickup window</span>
                    <select
                      value={form.returnSlot}
                      onChange={(e) => updateField('returnSlot', e.target.value)}
                    >
                      {returnSlots.map((rs) => (
                        <option key={rs} value={rs}>
                          {rs}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
            </div>

            {/* Fare Summary Card */}
            <aside className="fare-card">
              <div className="faretop">
                <div>
                  <span className="eyebrow">SERVER-VERIFIED QUOTE</span>
                  <h3>Your delivery estimate</h3>
                </div>
                <span className="estimate">LIVE ROUTE</span>
              </div>
              <div className="distance">
                <Waypoints size={18} />
                <span>Road route · ~{routeInfo.durationMin} min</span>
                <b>{routeInfo.distanceKm.toFixed(1)} km</b>
              </div>
              <div className="fareline">
                <span>Base delivery</span>
                <span>₹{pricing.baseFee}</span>
              </div>
              <div className="fareline">
                <span>Distance · {routeInfo.distanceKm.toFixed(1)} km × ₹8</span>
                <span>₹{pricing.distanceFee}</span>
              </div>
              {pricing.extraTiffinFee > 0 && (
                <div className="fareline">
                  <span>Extra tiffins · {form.count - 1} × ₹10</span>
                  <span>₹{pricing.extraTiffinFee}</span>
                </div>
              )}
              {(pricing.returnFee ?? 0) > 0 && (
                <div className="fareline">
                  <span>Empty dabba return ({form.returnSlot})</span>
                  <span>₹{pricing.returnFee}</span>
                </div>
              )}
              {pricing.batchDiscount > 0 && (
                <div className="fareline discount">
                  <span>Batch corridor discount</span>
                  <span>−₹{pricing.batchDiscount}</span>
                </div>
              )}
              <div className="faretotal">
                <span>Estimated total</span>
                <b>₹{pricing.total}</b>
              </div>
              <p className="disclaimer">
                Protected by Idempotency-Key + server-side pricing. Prototype demo only.
              </p>
              {error && <div className="error">{error}</div>}
              <div className="fare-cta-stack">
                <button
                  className="primary submit"
                  type="button"
                  disabled={submitting}
                  onClick={handleStartRazorpayBooking}
                >
                  <CreditCard size={16} />
                  {submitting ? 'Preparing checkout…' : `Pay ₹${pricing.total} (Razorpay Test)`}
                </button>
                <button className="secondary-btn submit-pod" type="submit" disabled={submitting}>
                  {submitting ? 'Securing booking…' : 'Confirm (Pay on Delivery)'}
                  <ArrowRight size={16} />
                </button>
              </div>
              <div className="safe">
                <ShieldCheck size={15} /> Masked phones · Dual scrypt OTP · Capability tokens
              </div>
            </aside>
          </form>
        </div>
      </section>

      <section className="how wrap section" id="how">
        <div className="sectionhead">
          <div>
            <span className="eyebrow">A SIMPLE FOUR-STEP JOURNEY</span>
            <h2>
              From their kitchen
              <br />
              <em>to your happy place.</em>
            </h2>
          </div>
          <p>
            Inspired by Mumbai dabbawalas,
            <br />
            engineered with modern backend reliability.
          </p>
        </div>
        <div className="steps">
          {STEPS.map(([n, t, d, Icon]) => (
            <article className="step" key={n}>
              <div className="stepicon">
                <Icon size={24} />
                <span>{n}</span>
              </div>
              <h3>{t}</h3>
              <p>{d}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="why" id="architecture">
        <div className="wrap">
          <div className="sectionhead">
            <div>
              <span className="eyebrow">SYSTEM DESIGN & SECURITY BUILT IN</span>
              <h2>
                Built like real infra,
                <br />
                <em>not just a mockup.</em>
              </h2>
            </div>
            <button type="button" className="secondary secondary-btn" onClick={() => setOpsOpen(true)}>
              Inspect live telemetry <ArrowRight size={16} />
            </button>
          </div>
          <div className="benefits arch-grid">
            {ARCHITECTURE_HIGHLIGHTS.map(([Icon, title, desc]) => (
              <article key={title}>
                <Icon size={22} />
                <h3>{title}</h3>
                <p>{desc}</p>
                <small>Active in prototype</small>
              </article>
            ))}
          </div>
          <div className="benefits benefits-second">
            {BENEFITS.map(([Icon, t, d, tag]) => (
              <article key={t}>
                <Icon size={22} />
                <h3>{t}</h3>
                <p>{d}</p>
                <small>{tag}</small>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="plans wrap section" id="plans">
        <div className="sectionhead">
          <div>
            <span className="eyebrow">MAKE IT A LITTLE ROUTINE</span>
            <h2>
              Home feels better
              <br />
              <em>when it’s a habit.</em>
            </h2>
          </div>
          <p>
            Sample plans for regular delivery.
            <br />
            Single Delivery reflects your live route estimate above.
          </p>
        </div>
        <div className="planrow">
          {[
            ['Single Delivery', 'One lovely lunch, priced by real distance.', `₹${singleDeliveryBase}`, 'per delivery (1 tiffin)', 'Live route quote'],
            ['Weekly Tiffin', 'A week of home-cooked happiness.', '₹599', 'per week', 'Save up to 12%'],
            ['Monthly Tiffin', 'Your people, looked after all month.', '₹2,199', 'per month', 'Save up to 20%'],
          ].map(([title, desc, amount, per, note], i) => (
            <article
              className={`plan ${plan === title ? 'selected' : ''} ${i === 1 ? 'popular' : ''}`}
              key={title}
            >
              {i === 1 && <span className="popular-tag">FAMILY FAVOURITE</span>}
              <span className="planicon">
                {i === 0 ? <Utensils /> : i === 1 ? <Heart /> : <Flame />}
              </span>
              <h3>{title}</h3>
              <p>{desc}</p>
              <div className="amount">
                {amount}
                <small> {per}</small>
              </div>
              <span className="save">{note}</span>
              <button
                onClick={() => {
                  setPlan(title);
                  if (title === 'Weekly Tiffin' || title === 'Monthly Tiffin') {
                    handleStartSubscriptionPlan(title);
                  } else {
                    document.getElementById('book')?.scrollIntoView({ behavior: 'smooth' });
                    notify('Single Delivery selected — complete booking above.');
                  }
                }}
              >
                {title === 'Single Delivery' ? (
                  plan === title ? (
                    <>
                      <Check size={16} /> Selected
                    </>
                  ) : (
                    'Book single delivery'
                  )
                ) : (
                  `Subscribe ${title.split(' ')[0]}`
                )}
              </button>
            </article>
          ))}
        </div>
        <p className="plan-note">Demonstrative pricing only. These are not actual Swiggy offers.</p>
      </section>

      <section className="closing wrap">
        <div>
          <span className="eyebrow">A LITTLE LOVE GOES A LONG WAY</span>
          <h2>
            They’ll taste the love
            <br />
            in every <em>bite.</em>
          </h2>
          <a className="primary" href="#book">
            Send a tiffin <ArrowRight size={17} />
          </a>
        </div>
        <div className="closingart">
          <div>🥘</div>
          <span>FROM HOME</span>
          <ArrowRight />
          <span>TO THEIR HEART</span>
          <Heart fill="currentColor" />
        </div>
      </section>

      <footer id="help">
        <div className="wrap foot">
          <div>
            <a className="brand" href="#top">
              <span className="brandmark">s</span>
              <span>
                swiggy<span className="orange">tiffin</span>
              </span>
            </a>
            <p>
              From home to desk.
              <br />
              Ghar ka khana, apno tak.
            </p>
            <small>
              Independent hackathon concept prototype.
              <br />
              Not an officially launched Swiggy service.
            </small>
          </div>
          <div>
            <b>Explore</b>
            <a href="#book">Live Route Picker</a>
            <a href="#how">How it works</a>
            <a href="#architecture">System design</a>
            <a href="#plans">Sample plans</a>
          </div>
          <div>
            <b>Operations</b>
            <a href="#book" onClick={(e) => { e.preventDefault(); setOpsOpen(true); }}>
              Ops Console
            </a>
            <a href="#help">Security & Privacy</a>
            <a href="mailto:hello@example.com">Contact</a>
          </div>
          <div>
            <span className="footnote">
              Made with care, for the ones
              <br />
              who make our day. <Heart size={14} />
            </span>
            <small>© 2026 Swiggy Tiffin Concept</small>
          </div>
        </div>
      </footer>

      {session && booking && view === 'track' && (
        <TrackingModal
          session={session}
          initialBooking={booking}
          demoOtps={demoOtps}
          dark={dark}
          onClose={() => setView('book')}
          onNotify={notify}
          onRoleSwitch={handleRoleSwitch}
          onBookingUpdate={(updated) => setBooking(updated)}
          onCancelAndReset={handleCancelAndReset}
        />
      )}

      <OpsDrawer open={opsOpen} onClose={() => setOpsOpen(false)} />

      <SubscriptionDrawer
        open={subDrawerOpen}
        subscription={subscription}
        token={subToken}
        onClose={() => setSubDrawerOpen(false)}
        onUpdate={(s) => setSubscription(s)}
        onDispatched={(res) => {
          setSubDrawerOpen(false);
          setSession({
            orderCode: res.booking.orderCode,
            tokens: res.tokens,
            activeRole: 'sender',
          });
          setBooking(res.booking);
          setDemoOtps(res.demoOtps);
          setView('track');
        }}
        onNotify={notify}
        onStartNewPlan={(planName) => {
          setSubDrawerOpen(false);
          handleStartSubscriptionPlan(planName);
        }}
      />

      {rzpOrder && (
        <RazorpayCheckoutModal
          order={rzpOrder}
          title={
            rzpMode === 'booking'
              ? `Tiffin Delivery · ${form.destinationName}`
              : `${rzpMode} Subscription`
          }
          subtitle={
            rzpMode === 'booking'
              ? `${routeInfo.distanceKm.toFixed(1)} km · ${form.slot}${form.returnTiffin ? ' + Return Dabba' : ''}`
              : `${form.pickupName || 'Family'} → ${form.destinationName} (${form.slot})`
          }
          onSuccess={handleRazorpaySuccess}
          onCancel={() => {
            setRzpOrder(null);
            setRzpMode(null);
          }}
        />
      )}

      {toast && (
        <div className="toast">
          <Check size={17} />
          {toast}
        </div>
      )}
    </main>
  );
}
