export type Role = 'sender' | 'recipient' | 'partner';

export interface PlaceSuggestion {
  name: string;
  label: string;
  lat: number;
  lng: number;
  source?: 'preset' | 'photon';
  area?: string;
  kind?: 'home' | 'campus';
}

export interface RouteInfo {
  distanceKm: number;
  durationMin: number;
  polyline: [number, number][];
  source: 'osrm' | 'fallback';
  cached: boolean;
}

export interface PricingBreakdown {
  baseFee: number;
  distanceFee: number;
  extraTiffinFee: number;
  returnFee?: number;
  surgeFee: number;
  batchDiscount: number;
  total: number;
  perKmRate?: number;
  extraTiffinRate?: number;
}

export interface SlotInfo {
  slot: string;
  booked: number;
  max: number;
  remaining: number;
  fillPercent: number;
  status: 'open' | 'filling' | 'full';
}

export interface DeliveryEvent {
  id: number;
  fromStatus: number | null;
  toStatus: number;
  stageLabel: string;
  actorRole: string;
  note: string;
  lat: number | null;
  lng: number | null;
  createdAt: string;
}

export interface BatchInfo {
  batchCode: string;
  orderCount: number;
  maxOrders: number;
  pickupCell: string;
  dropCell: string;
  status: string;
}

export interface ThermalSla {
  active: boolean;
  windowMinutes: number;
  state: 'waiting' | 'healthy' | 'watch' | 'breached' | 'completed';
  elapsedMinutes: number;
  remainingMinutes: number;
  collectedAt: string | null;
  deadlineAt: string | null;
}

export interface BookingDTO {
  orderCode: string;
  role: Role;
  statusIndex: number;
  status: string;
  statusKey: string;
  allowedNextStatuses: number[];
  pickupAddress: string;
  pickupDetails: string;
  pickupName: string;
  pickupPhoneMasked: string;
  pickupLat: number;
  pickupLng: number;
  pickupGeohash: string;
  destinationName: string;
  dropAddress: string;
  recipientName: string;
  recipientPhoneMasked: string;
  dropLat: number;
  dropLng: number;
  dropGeohash: string;
  date: string;
  slot: string;
  count: number;
  returnTiffin?: boolean;
  returnSlot?: string;
  subscriptionCode?: string | null;
  paymentStatus?: string;
  razorpayOrderId?: string | null;
  instructions: string;
  distanceKm: number;
  durationMin: number;
  routeSource: 'osrm' | 'fallback';
  routePolyline: [number, number][];
  pricing: PricingBreakdown;
  price: number;
  partner: {
    name: string;
    rating: number;
    vehicle: string;
    lat: number;
    lng: number;
  } | null;
  batch: BatchInfo | null;
  security: {
    pickupOtpVerified: boolean;
    pickupOtpLocked: boolean;
    pickupOtpAttemptsLeft: number;
    dropOtpVerified: boolean;
    dropOtpLocked: boolean;
    dropOtpAttemptsLeft: number;
    sealCode: string | null;
    sealConfirmedByRecipient: boolean;
    geofenceRadiusMeters: number;
    sosActive: boolean;
    sosTriggeredAt: string | null;
  };
  thermalSla: ThermalSla;
  cancellationReason: string | null;
  deliveredAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
  version: number;
  events: DeliveryEvent[];
}

export interface BookingTokens {
  senderToken?: string;
  recipientToken?: string;
  partnerToken?: string;
}

export interface BookingSession {
  orderCode: string;
  tokens: BookingTokens;
  activeRole: Role;
}

export interface DemoOtps {
  pickupOtp: string;
  dropOtp: string;
}

export interface CircuitBreakerStatus {
  name: string;
  state: 'CLOSED' | 'HALF_OPEN' | 'OPEN';
  failures: number;
  openSecondsRemaining: number;
  lastError: string | null;
}

export interface OpsOverview {
  mode: 'postgres' | 'demo';
  timestamp: string;
  totals: {
    totalOrders: number;
    activeOrders: number;
    deliveredOrders: number;
    cancelledOrders: number;
    batches: number;
    slotBooked: number;
    slotCapacity: number;
  };
  stageCounts: { stage: number; label: string; count: number }[];
  batches: (BatchInfo & { date: string; slot: string })[];
  partners: { code: string; name: string; rating: number; vehicle: string; available: boolean }[];
  outbox: { pending: number; processed: number };
  realtime: { adapter: string; activeStreams: number };
  routing: {
    routeCacheSize: number;
    geocodeCacheSize: number;
    routeCacheHitRate: number;
    routeHits: number;
    routeMisses: number;
    routeFallbacks: number;
    geocodeHits: number;
    geocodeMisses: number;
    breakers: CircuitBreakerStatus[];
  };
  recentAudit: {
    id: number;
    orderCode: string | null;
    eventType: string;
    severity: string;
    actorRole: string;
    createdAt: string;
  }[];
  recentEvents: {
    id: number;
    orderCode: string;
    fromStatus: number | null;
    toStatus: number;
    stageLabel: string;
    actorRole: string;
    createdAt: string;
  }[];
}

export interface SubscriptionDTO {
  subCode: string;
  planName: 'Weekly Tiffin' | 'Monthly Tiffin';
  pickupAddress: string;
  pickupDetails: string;
  pickupName: string;
  pickupPhoneMasked: string;
  pickupLat: number;
  pickupLng: number;
  destinationName: string;
  dropAddress: string;
  recipientName: string;
  recipientPhoneMasked: string;
  dropLat: number;
  dropLng: number;
  slot: string;
  count: number;
  returnTiffin: boolean;
  returnSlot: string;
  startDate: string;
  totalDays: number;
  remainingCredits: number;
  skippedDates: string[];
  walletBalanceRupees: number;
  status: 'active' | 'paused';
  price: number;
  paymentStatus: string;
  razorpayOrderId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RazorpayOrderDTO {
  mode: 'razorpay_live_test' | 'razorpay_sandbox';
  keyId: string;
  orderId: string;
  amountPaise: number;
  amountRupees: number;
  currency: string;
}
