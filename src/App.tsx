import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowRight,
  Check,
  ChevronDown,
  Clock3,
  Flame,
  Heart,
  HelpCircle,
  Home,
  KeyRound,
  Layers,
  MapPin,
  Menu,
  Moon,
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
  fetchBookingByToken,
  fetchMeta,
  fetchRouteQuote,
  fetchSlotAvailability,
} from './api';
import { LocationSearchInput } from './components/LocationSearchInput';
import { OpsDrawer } from './components/OpsDrawer';
import { RouteMap } from './components/RouteMap';
import { TrackingModal } from './components/TrackingModal';
import type {
  BookingDTO,
  BookingSession,
  DemoOtps,
  PlaceSuggestion,
  PricingBreakdown,
  Role,
  RouteInfo,
  SlotInfo,
} from './types';

const DEFAULT_SLOTS = [
  '11:00 AM – 11:30 AM',
  '11:30 AM – 12:00 PM',
  '12:00 PM – 12:30 PM',
  '12:30 PM – 1:00 PM',
  '1:00 PM – 1:30 PM',
];

interface CityOption {
  id: string;
  city: string;
  state: string;
  lat: number;
  lng: number;
  homes: PlaceSuggestion[];
  campuses: PlaceSuggestion[];
}

const CITY_OPTIONS: CityOption[] = [
  {
    id: 'bengaluru',
    city: 'Bengaluru',
    state: 'Karnataka',
    lat: 12.9716,
    lng: 77.5946,
    homes: [
      { name: 'Indiranagar 12th Main', label: 'Indiranagar 12th Main, Bengaluru', lat: 12.9719, lng: 77.6412, kind: 'home' },
      { name: 'Koramangala 4th Block', label: 'Koramangala 4th Block, Bengaluru', lat: 12.9352, lng: 77.6245, kind: 'home' },
      { name: 'Jayanagar 4th Block', label: 'Jayanagar 4th Block, Bengaluru', lat: 12.9255, lng: 77.5838, kind: 'home' },
    ],
    campuses: [
      { name: 'Christ University Central Campus', label: 'Christ University, Hosur Road, Bengaluru', lat: 12.9345, lng: 77.6061, kind: 'campus' },
      { name: 'RV College of Engineering', label: 'RV College of Engineering, Mysore Rd, Bengaluru', lat: 12.9237, lng: 77.4987, kind: 'campus' },
      { name: 'IISc Main Gate', label: 'Indian Institute of Science, Malleshwaram, Bengaluru', lat: 13.0219, lng: 77.5671, kind: 'campus' },
    ],
  },
  {
    id: 'mumbai',
    city: 'Mumbai',
    state: 'Maharashtra',
    lat: 19.076,
    lng: 72.8777,
    homes: [
      { name: 'Bandra West', label: 'Pali Hill, Bandra West, Mumbai', lat: 19.0607, lng: 72.8266, kind: 'home' },
      { name: 'Dadar East', label: 'Hindu Colony, Dadar East, Mumbai', lat: 19.0178, lng: 72.8478, kind: 'home' },
      { name: 'Powai Hiranandani', label: 'Hiranandani Gardens, Powai, Mumbai', lat: 19.1197, lng: 72.9051, kind: 'home' },
    ],
    campuses: [
      { name: 'IIT Bombay', label: 'IIT Bombay Main Gate, Powai, Mumbai', lat: 19.1334, lng: 72.9133, kind: 'campus' },
      { name: "St. Xavier's College", label: "St. Xavier's College, Fort, Mumbai", lat: 18.9426, lng: 72.8312, kind: 'campus' },
      { name: 'BKC Financial Hub', label: 'Bandra Kurla Complex, Mumbai', lat: 19.0653, lng: 72.868, kind: 'campus' },
    ],
  },
  {
    id: 'delhi',
    city: 'New Delhi',
    state: 'Delhi NCR',
    lat: 28.6139,
    lng: 77.209,
    homes: [
      { name: 'Lajpat Nagar II', label: 'Lajpat Nagar II, New Delhi', lat: 28.5677, lng: 77.2433, kind: 'home' },
      { name: 'Hauz Khas', label: 'Hauz Khas Enclave, New Delhi', lat: 28.5494, lng: 77.2001, kind: 'home' },
      { name: 'Rohini Sector 7', label: 'Rohini Sector 7, New Delhi', lat: 28.7097, lng: 77.1157, kind: 'home' },
    ],
    campuses: [
      { name: 'DU North Campus', label: 'Delhi University North Campus, New Delhi', lat: 28.6892, lng: 77.2106, kind: 'campus' },
      { name: 'IIT Delhi', label: 'IIT Delhi Main Gate, Hauz Khas, New Delhi', lat: 28.545, lng: 77.1926, kind: 'campus' },
      { name: 'Connaught Place', label: 'Connaught Place Inner Circle, New Delhi', lat: 28.6315, lng: 77.2167, kind: 'campus' },
    ],
  },
  {
    id: 'hyderabad',
    city: 'Hyderabad',
    state: 'Telangana',
    lat: 17.385,
    lng: 78.4867,
    homes: [
      { name: 'Banjara Hills', label: 'Road No 12, Banjara Hills, Hyderabad', lat: 17.4156, lng: 78.4347, kind: 'home' },
      { name: 'Madhapur', label: 'Ayyappa Society, Madhapur, Hyderabad', lat: 17.4483, lng: 78.3915, kind: 'home' },
      { name: 'Kukatpally', label: 'KPHB Colony, Kukatpally, Hyderabad', lat: 17.4948, lng: 78.3996, kind: 'home' },
    ],
    campuses: [
      { name: 'IIIT Hyderabad', label: 'IIIT Hyderabad, Gachibowli, Hyderabad', lat: 17.4455, lng: 78.3489, kind: 'campus' },
      { name: 'HITEC City', label: 'Cyber Towers, HITEC City, Hyderabad', lat: 17.4504, lng: 78.3812, kind: 'campus' },
      { name: 'Osmania University', label: 'Osmania University, Tarnaka, Hyderabad', lat: 17.414, lng: 78.5287, kind: 'campus' },
    ],
  },
  {
    id: 'pune',
    city: 'Pune',
    state: 'Maharashtra',
    lat: 18.5204,
    lng: 73.8567,
    homes: [
      { name: 'Kothrud', label: 'Paud Road, Kothrud, Pune', lat: 18.5074, lng: 73.8077, kind: 'home' },
      { name: 'Kalyani Nagar', label: 'Central Ave, Kalyani Nagar, Pune', lat: 18.5463, lng: 73.9033, kind: 'home' },
      { name: 'Baner', label: 'Baner Road, Pune', lat: 18.559, lng: 73.7868, kind: 'home' },
    ],
    campuses: [
      { name: 'COEP University', label: 'COEP Technological University, Shivajinagar, Pune', lat: 18.5293, lng: 73.8565, kind: 'campus' },
      { name: 'Symbiosis Viman Nagar', label: 'Symbiosis Campus, Viman Nagar, Pune', lat: 18.5679, lng: 73.9143, kind: 'campus' },
      { name: 'Hinjewadi Phase 1', label: 'Rajiv Gandhi Infotech Park, Hinjewadi, Pune', lat: 18.5913, lng: 73.7389, kind: 'campus' },
    ],
  },
  {
    id: 'chennai',
    city: 'Chennai',
    state: 'Tamil Nadu',
    lat: 13.0827,
    lng: 80.2707,
    homes: [
      { name: 'Adyar', label: 'Gandhi Nagar, Adyar, Chennai', lat: 13.0012, lng: 80.2565, kind: 'home' },
      { name: 'Anna Nagar', label: '2nd Avenue, Anna Nagar, Chennai', lat: 13.085, lng: 80.2101, kind: 'home' },
      { name: 'T. Nagar', label: 'Usman Road, T. Nagar, Chennai', lat: 13.0418, lng: 80.2341, kind: 'home' },
    ],
    campuses: [
      { name: 'IIT Madras', label: 'IIT Madras Gajendra Circle, Adyar, Chennai', lat: 12.9915, lng: 80.2337, kind: 'campus' },
      { name: 'Anna University', label: 'Anna University, Guindy, Chennai', lat: 13.0111, lng: 80.2363, kind: 'campus' },
      { name: 'Tidel Park', label: 'Tidel Park, Taramani, Chennai', lat: 12.9896, lng: 80.2485, kind: 'campus' },
    ],
  },
];

const DEFAULT_HUBS: PlaceSuggestion[] = [
  ...CITY_OPTIONS[0].homes,
  ...CITY_OPTIONS[0].campuses,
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
  const [selectedCity, setSelectedCity] = useState<CityOption>(CITY_OPTIONS[0]);
  const [cityMenuOpen, setCityMenuOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [opsOpen, setOpsOpen] = useState(false);
  const [slots, setSlots] = useState<string[]>(DEFAULT_SLOTS);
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

  // Load metadata (slots)
  useEffect(() => {
    fetchMeta()
      .then((meta) => {
        if (meta.slots?.length) setSlots(meta.slots);
      })
      .catch(() => {
        // Keep local defaults gracefully
      });
  }, []);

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
  }, [form.pickupLat, form.pickupLng, form.dropLat, form.dropLng, form.count, form.slot]);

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

  const homePresets = useMemo(() => selectedCity.homes, [selectedCity]);
  const campusPresets = useMemo(() => selectedCity.campuses, [selectedCity]);
  const singleDeliveryBase = useMemo(() => pricing.baseFee + pricing.distanceFee, [pricing.baseFee, pricing.distanceFee]);

  function handleSelectCity(city: CityOption) {
    setSelectedCity(city);
    setCityMenuOpen(false);
    const defaultHome = city.homes[0];
    const defaultCampus = city.campuses[0];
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
    idempotencyKeyRef.current = newIdempotencyKey();
    notify(`Switched to ${city.city}, ${city.state}`);
  }

  function updateField<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
    idempotencyKeyRef.current = newIdempotencyKey();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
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
      return;
    }
    if (form.pickupAddress.trim().toLowerCase() === form.dropAddress.trim().toLowerCase()) {
      setError('Pickup and destination addresses must be different.');
      return;
    }
    const pDigits = form.pickupPhone.replace(/\D/g, '');
    const rDigits = form.recipientPhone.replace(/\D/g, '');
    if (!/^[6-9]\d{9}$/.test(pDigits) || !/^[6-9]\d{9}$/.test(rDigits)) {
      setError('Enter valid 10-digit Indian mobile numbers starting with 6–9.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await createBooking(
        {
          ...form,
          pickupPhone: pDigits,
          recipientPhone: rDigits,
          count: Number(form.count),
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
        <div className="city-picker-wrap">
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
            <div className="city-dropdown" role="menu">
              {CITY_OPTIONS.map((c) => (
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
              <button className="primary submit" type="submit" disabled={submitting}>
                {submitting ? 'Securing booking…' : 'Confirm tiffin booking'}
                <ArrowRight size={18} />
              </button>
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
                  notify(`${title} selected — sample plan only`);
                }}
              >
                {plan === title ? (
                  <>
                    <Check size={16} /> Selected
                  </>
                ) : (
                  'Choose plan'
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

      {toast && (
        <div className="toast">
          <Check size={17} />
          {toast}
        </div>
      )}
    </main>
  );
}
