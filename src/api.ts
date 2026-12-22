import type {
  BatchInfo,
  BookingDTO,
  BookingTokens,
  DemoOtps,
  OpsOverview,
  PlaceSuggestion,
  PricingBreakdown,
  RazorpayOrderDTO,
  RouteInfo,
  SlotInfo,
  SubscriptionDTO,
} from './types';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    const message =
      (data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
        ? data.error
        : `Request failed (${res.status})`);
    const err = new Error(message) as Error & { status?: number; code?: string };
    err.status = res.status;
    if (data && typeof data === 'object' && 'code' in data && typeof data.code === 'string') {
      err.code = data.code;
    }
    throw err;
  }
  return data as T;
}

export async function fetchMeta(): Promise<{
  slots: string[];
  returnSlots: string[];
  stages: string[];
  hubs: PlaceSuggestion[];
}> {
  return requestJson('/api/meta');
}

export async function fetchHealth(): Promise<{ ok: boolean; database: string }> {
  return requestJson('/api/health');
}

export async function geocodeAddress(
  q: string,
  lat?: number,
  lng?: number
): Promise<{ results: PlaceSuggestion[]; cached: boolean }> {
  const params = new URLSearchParams({ q });
  if (lat !== undefined && lng !== undefined) {
    params.set('lat', String(lat));
    params.set('lng', String(lng));
  }
  return requestJson(`/api/geocode?${params.toString()}`);
}

export async function fetchRouteQuote(params: {
  pickupLat: number;
  pickupLng: number;
  dropLat: number;
  dropLng: number;
  count: number;
  slot: string;
  returnTiffin?: boolean;
}): Promise<{ route: RouteInfo; pricing: PricingBreakdown }> {
  return requestJson('/api/route', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
}

export async function fetchSlotAvailability(
  date: string,
  lat: number,
  lng: number
): Promise<{ date: string; zoneKey: string; slots: SlotInfo[] }> {
  const params = new URLSearchParams({ date, lat: String(lat), lng: String(lng) });
  return requestJson(`/api/slots?${params.toString()}`);
}

export async function createBooking(
  payload: Record<string, unknown>,
  idempotencyKey: string
): Promise<{
  booking: BookingDTO;
  stages: string[];
  tokens: Required<BookingTokens>;
  demoOtps: DemoOtps;
  batch: BatchInfo;
  idempotentReplay?: boolean;
}> {
  return requestJson('/api/bookings', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': idempotencyKey,
    },
    body: JSON.stringify(payload),
  });
}

export async function fetchBookingByToken(token: string): Promise<{ booking: BookingDTO; stages: string[] }> {
  return requestJson(`/api/bookings/${encodeURIComponent(token)}`);
}

export async function verifyBookingOtp(
  token: string,
  kind: 'pickup' | 'drop',
  otp: string
): Promise<{ ok: boolean; booking: BookingDTO }> {
  return requestJson(`/api/bookings/${encodeURIComponent(token)}/otp/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind, otp }),
  });
}

export async function transitionBookingStatus(
  token: string,
  payload: {
    statusIndex: number;
    lat?: number;
    lng?: number;
    otp?: string;
    sealCode?: string;
    note?: string;
    reason?: string;
  }
): Promise<{ booking: BookingDTO; statusIndex: number; status: string }> {
  return requestJson(`/api/bookings/${encodeURIComponent(token)}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function pushPartnerLocation(
  token: string,
  lat: number,
  lng: number
): Promise<{ lat: number; lng: number; updatedAt: string }> {
  return requestJson(`/api/bookings/${encodeURIComponent(token)}/location`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lat, lng }),
  });
}

export async function confirmSealIntegrity(
  token: string,
  intact: boolean
): Promise<{ sealCode: string; intact: boolean }> {
  return requestJson(`/api/bookings/${encodeURIComponent(token)}/seal/confirm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ intact }),
  });
}

export async function triggerTripSos(
  token: string,
  message?: string
): Promise<{ sosActive: boolean; triggeredAt: string }> {
  return requestJson(`/api/bookings/${encodeURIComponent(token)}/sos`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: message || 'Emergency assistance requested from tracking screen.' }),
  });
}

export async function fetchOpsOverview(): Promise<OpsOverview> {
  return requestJson('/api/ops/overview');
}

export async function createRazorpayTestOrder(payload: {
  pickupLat: number;
  pickupLng: number;
  dropLat: number;
  dropLng: number;
  count: number;
  slot: string;
  returnTiffin?: boolean;
  planName?: 'Weekly Tiffin' | 'Monthly Tiffin';
}): Promise<RazorpayOrderDTO> {
  return requestJson('/api/payments/razorpay/order', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function executeRazorpaySandboxPay(orderId: string): Promise<{
  orderId: string;
  paymentId: string;
  signature: string;
}> {
  return requestJson('/api/payments/razorpay/sandbox-pay', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ orderId }),
  });
}

export async function verifyRazorpayPayment(payload: {
  orderId: string;
  paymentId: string;
  signature: string;
}): Promise<{ verified: boolean; orderId: string; paymentId: string }> {
  return requestJson('/api/payments/razorpay/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function createSubscription(
  payload: Record<string, unknown>
): Promise<{ subscription: SubscriptionDTO; token: string }> {
  return requestJson('/api/subscriptions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function fetchSubscription(
  token: string
): Promise<{ subscription: SubscriptionDTO }> {
  return requestJson(`/api/subscriptions/${encodeURIComponent(token)}`);
}

export async function skipSubscriptionDay(
  token: string,
  date: string
): Promise<{ subscription: SubscriptionDTO; skipped: boolean }> {
  return requestJson(`/api/subscriptions/${encodeURIComponent(token)}/skip`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ date }),
  });
}

export async function toggleSubscriptionPause(
  token: string
): Promise<{ subscription: SubscriptionDTO }> {
  return requestJson(`/api/subscriptions/${encodeURIComponent(token)}/pause`, {
    method: 'POST',
  });
}

export async function dispatchSubscriptionOrder(
  token: string,
  date?: string
): Promise<{
  subscription: SubscriptionDTO;
  booking: BookingDTO;
  tokens: Required<BookingTokens>;
  demoOtps: DemoOtps;
  batch: BatchInfo;
}> {
  return requestJson(`/api/subscriptions/${encodeURIComponent(token)}/dispatch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(date ? { date } : {}),
  });
}
