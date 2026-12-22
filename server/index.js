import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import pg from 'pg';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  BENGALURU_HUBS,
  CITIES,
  RETURN_SLOTS,
  SLOTS,
  STAGES,
  SUBSCRIPTION_PLANS,
} from './lib/constants.js';
import { eventHub } from './lib/events.js';
import {
  createRazorpayOrder,
  issueSandboxPayment,
  verifyRazorpaySignature,
} from './lib/payments.js';
import { calculateFare, PRICING_CONFIG } from './lib/pricing.js';
import { geocodePlaces, getRoutingHealth, resolveRoute } from './lib/routing.js';
import { hashRequestBody, safeCompareStrings } from './lib/security.js';
import { HttpError, TiffinStore } from './lib/store.js';
import {
  advanceStatusSchema,
  createBookingSchema,
  createSubscriptionSchema,
  geocodeQuerySchema,
  locationUpdateSchema,
  razorpayOrderSchema,
  razorpayVerifySchema,
  routeRequestSchema,
  sealConfirmSchema,
  skipDaySchema,
  slotQuerySchema,
  sosSchema,
  verifyOtpSchema,
} from './lib/validation.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

// Security headers with CSP tuned for CARTO/OSM map tiles + Google Fonts
app.use(
  helmet({
    crossOriginEmbedderPolicy: false,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: [
          "'self'",
          'data:',
          'blob:',
          'https://*.basemaps.cartocdn.com',
          'https://*.tile.openstreetmap.org',
          'https://tile.openstreetmap.org',
          'https://server.arcgisonline.com',
        ],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
  })
);

// Strict CORS allowlist (auto-includes Railway public domain when deployed)
const allowedOrigins = (
  process.env.ALLOWED_ORIGINS ||
  'http://localhost:5173,http://127.0.0.1:5173,http://localhost:4000'
)
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

if (process.env.RAILWAY_PUBLIC_DOMAIN) {
  allowedOrigins.push(`https://${process.env.RAILWAY_PUBLIC_DOMAIN}`);
}

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: false,
    methods: ['GET', 'POST', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Idempotency-Key', 'X-Ops-Key'],
    exposedHeaders: ['X-Request-Id', 'X-Idempotent-Replay'],
  })
);

app.use(express.json({ limit: '16kb' }));

// Request ID + structured JSON observability logger
app.use((req, res, next) => {
  const reqId = randomUUID();
  const startedAt = Date.now();
  req.requestId = reqId;
  res.setHeader('X-Request-Id', reqId);

  res.on('finish', () => {
    if (req.path.startsWith('/api')) {
      console.log(
        JSON.stringify({
          ts: new Date().toISOString(),
          reqId,
          method: req.method,
          path: req.path.replace(/\/bookings\/[^/]+/, '/bookings/:token'),
          status: res.statusCode,
          ms: Date.now() - startedAt,
        })
      );
    }
  });
  next();
});

// Rate limiters
const apiLimiter = rateLimit({
  windowMs: 60_000,
  max: 180,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please slow down.' },
});
const bookingLimiter = rateLimit({
  windowMs: 60_000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many booking attempts. Please wait a minute.' },
});
const otpLimiter = rateLimit({
  windowMs: 60_000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many OTP verification attempts. Please wait.' },
});
const geoLimiter = rateLimit({
  windowMs: 60_000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Map lookup rate limit reached. Try again shortly.' },
});

app.use('/api', apiLimiter);

// Database + Store initialization
const pool = process.env.DATABASE_URL
  ? new pg.Pool({
      connectionString: process.env.DATABASE_URL,
      max: 10,
      idleTimeoutMillis: 30_000,
    })
  : null;

const store = new TiffinStore(pool, root);
await store.init();

// Background async outbox worker (swappable for BullMQ / Redis later)
const outboxTimer = setInterval(async () => {
  try {
    const processed = await store.processOutboxBatch();
    if (processed > 0) {
      console.log(JSON.stringify({ ts: new Date().toISOString(), worker: 'outbox', processed }));
    }
  } catch (err) {
    console.error(JSON.stringify({ ts: new Date().toISOString(), worker: 'outbox', error: err.message }));
  }
}, 2000);
outboxTimer.unref();

// Helpers
function clientIp(req) {
  return String(req.ip || req.socket?.remoteAddress || 'unknown').slice(0, 64);
}

function validate(schema, input) {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    throw new HttpError(
      400,
      firstIssue?.message || 'Invalid request payload.',
      'VALIDATION_ERROR',
      parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }))
    );
  }
  return parsed.data;
}

async function resolveBookingOrThrow(req) {
  const token = String(req.params.token || '').trim();
  const resolved = await store.resolveByToken(token);
  if (!resolved) {
    await store.logSecurityAudit(null, 'TOKEN_LOOKUP_MISS', 'warn', 'anonymous', clientIp(req), {
      tokenLength: token.length,
    });
    throw new HttpError(
      404,
      'Order not found or tracking token is invalid. Public order codes alone cannot expose booking details.',
      'NOT_FOUND'
    );
  }
  return resolved;
}

function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

// 1. Health & Public Metadata
app.get(
  '/api/health',
  asyncHandler(async (_req, res) => {
    try {
      const db = await store.ping();
      res.json({
        ok: true,
        ...db,
        routing: getRoutingHealth(),
        realtime: eventHub.getStats(),
      });
    } catch {
      res.status(503).json({ ok: false, database: 'unavailable' });
    }
  })
);

app.get('/api/meta', (_req, res) => {
  res.json({
    slots: SLOTS,
    returnSlots: RETURN_SLOTS,
    stages: STAGES,
    pricing: PRICING_CONFIG,
    subscriptionPlans: SUBSCRIPTION_PLANS,
    cities: CITIES,
    hubs: BENGALURU_HUBS,
  });
});

// 2. Geocoding proxy (Photon + Bengaluru preset fallback + cache + circuit breaker)
app.get(
  '/api/geocode',
  geoLimiter,
  asyncHandler(async (req, res) => {
    const query = validate(geocodeQuerySchema, req.query);
    const data = await geocodePlaces(query.q, query.lat, query.lng);
    res.json(data);
  })
);

// 3. Driving route proxy + server-side fare quote (OSRM + cache + circuit breaker)
app.post(
  '/api/route',
  geoLimiter,
  asyncHandler(async (req, res) => {
    const body = validate(routeRequestSchema, req.body);
    const route = await resolveRoute(body.pickupLat, body.pickupLng, body.dropLat, body.dropLng);
    const pricing = calculateFare({
      distanceKm: route.distanceKm,
      count: body.count,
      slot: body.slot,
      isBatched: false,
      returnTiffin: body.returnTiffin,
    });
    res.json({ route, pricing });
  })
);

// 4. Live slot capacity
app.get(
  '/api/slots',
  asyncHandler(async (req, res) => {
    const query = validate(slotQuerySchema, req.query);
    const availability = await store.getSlotAvailability(query.date, query.lat, query.lng);
    res.json(availability);
  })
);

// 5. Create booking (idempotent, validated, server-side fare, batched, dual OTP, capability tokens)
app.post(
  '/api/bookings',
  bookingLimiter,
  asyncHandler(async (req, res) => {
    const input = validate(createBookingSchema, req.body);
    const idempotencyKey = String(req.get('Idempotency-Key') || '').trim().slice(0, 128);
    const requestHash = hashRequestBody(input);

    if (idempotencyKey) {
      const existing = await store.getIdempotency(idempotencyKey);
      if (existing) {
        if (existing.requestHash !== requestHash) {
          throw new HttpError(
            422,
            'This Idempotency-Key was already used with a different booking payload.',
            'IDEMPOTENCY_CONFLICT'
          );
        }
        res.setHeader('X-Idempotent-Replay', 'true');
        return res.status(existing.statusCode).json({
          ...existing.responseJson,
          idempotentReplay: true,
        });
      }
    }

    // Verify Razorpay payment signature if payment details are provided
    if (input.razorpayOrderId || input.razorpayPaymentId || input.razorpaySignature) {
      const check = verifyRazorpaySignature({
        orderId: input.razorpayOrderId,
        paymentId: input.razorpayPaymentId,
        signature: input.razorpaySignature,
      });
      if (!check.valid) {
        await store.logSecurityAudit(null, 'PAYMENT_SIGNATURE_INVALID', 'critical', 'sender', clientIp(req), {
          orderId: input.razorpayOrderId,
        });
        throw new HttpError(402, check.reason, 'PAYMENT_SIGNATURE_INVALID');
      }
    }

    // Server ALWAYS resolves road distance & fare (ignores client price/distanceKm)
    const route = await resolveRoute(input.pickupLat, input.pickupLng, input.dropLat, input.dropLng);
    const existingBatchOrders = await store.checkExistingBatch(
      input.date,
      input.slot,
      input.pickupLat,
      input.pickupLng,
      input.dropLat,
      input.dropLng
    );
    const pricing = calculateFare({
      distanceKm: route.distanceKm,
      count: input.count,
      slot: input.slot,
      isBatched: existingBatchOrders >= 1,
      returnTiffin: input.returnTiffin,
    });

    const result = await store.createBooking(input, route, pricing, clientIp(req));
    const responsePayload = {
      booking: result.booking,
      stages: STAGES,
      tokens: result.tokens,
      demoOtps: result.demoOtps,
      batch: result.batch,
    };

    if (idempotencyKey) {
      await store.saveIdempotency(idempotencyKey, requestHash, 201, responsePayload);
    }

    res.status(201).json(responsePayload);
  })
);

// 6. Read booking (strictly via high-entropy capability token — blocks order-code enumeration)
app.get(
  '/api/bookings/:token',
  asyncHandler(async (req, res) => {
    const { record, role } = await resolveBookingOrThrow(req);
    const [events, batch] = await Promise.all([
      store.getEvents(record.orderCode),
      store.getBatch(record.batchCode),
    ]);
    res.json({
      booking: store.serializeBooking(record, role, events, batch),
      stages: STAGES,
    });
  })
);

// 7. Server-Sent Events live tracking stream
app.get(
  '/api/bookings/:token/stream',
  asyncHandler(async (req, res) => {
    const { record, role } = await resolveBookingOrThrow(req);
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const sendEvent = (event, data) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    const [events, batch] = await Promise.all([
      store.getEvents(record.orderCode),
      store.getBatch(record.batchCode),
    ]);
    sendEvent('snapshot', {
      booking: store.serializeBooking(record, role, events, batch),
      timestamp: new Date().toISOString(),
    });

    const unsubscribe = eventHub.subscribeOrder(record.orderCode, (msg) => {
      sendEvent(msg.event, msg);
    });

    const heartbeat = setInterval(() => {
      sendEvent('ping', { ts: Date.now() });
    }, 20_000);

    req.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  })
);

// 8. Verify Pickup / Drop OTP (hashed scrypt + attempt cap + lockout)
app.post(
  '/api/bookings/:token/otp/verify',
  otpLimiter,
  asyncHandler(async (req, res) => {
    const { record, role } = await resolveBookingOrThrow(req);
    const body = validate(verifyOtpSchema, req.body);
    const result = await store.verifyOtp(record, role, body.kind, body.otp, clientIp(req));
    const [events, batch] = await Promise.all([
      store.getEvents(record.orderCode),
      store.getBatch(record.batchCode),
    ]);
    res.json({
      ...result,
      booking: store.serializeBooking(record, role, events, batch),
    });
  })
);

// 9. Advance FSM status (RBAC + Geofence + OTP + Seal + Optimistic Locking)
app.patch(
  '/api/bookings/:token/status',
  asyncHandler(async (req, res) => {
    const { record, role } = await resolveBookingOrThrow(req);
    const body = validate(advanceStatusSchema, req.body);
    const booking = await store.transitionStatus(record, role, body, clientIp(req));
    res.json({ booking, statusIndex: booking.statusIndex, status: booking.status });
  })
);

// 10. Push live partner GPS coordinate
app.post(
  '/api/bookings/:token/location',
  asyncHandler(async (req, res) => {
    const { record, role } = await resolveBookingOrThrow(req);
    const body = validate(locationUpdateSchema, req.body);
    const result = await store.updatePartnerLocation(record, role, body.lat, body.lng);
    res.json(result);
  })
);

// 11. Recipient confirms tamper-evident seal
app.post(
  '/api/bookings/:token/seal/confirm',
  asyncHandler(async (req, res) => {
    const { record, role } = await resolveBookingOrThrow(req);
    const body = validate(sealConfirmSchema, req.body);
    const result = await store.confirmSeal(record, role, body.intact, clientIp(req));
    res.json(result);
  })
);

// 12. Emergency SOS trigger
app.post(
  '/api/bookings/:token/sos',
  asyncHandler(async (req, res) => {
    const { record, role } = await resolveBookingOrThrow(req);
    const body = validate(sosSchema, req.body);
    const result = await store.triggerSos(record, role, body.message, clientIp(req));
    res.json(result);
  })
);

// 13. Razorpay Test Checkout (server-calculated amount + HMAC-SHA256 verification)
app.post(
  '/api/payments/razorpay/order',
  bookingLimiter,
  asyncHandler(async (req, res) => {
    const body = validate(razorpayOrderSchema, req.body);
    let amountRupees = 0;

    if (body.planName) {
      const planMeta = SUBSCRIPTION_PLANS[body.planName];
      amountRupees = planMeta.price + (body.returnTiffin ? planMeta.days * 12 : 0);
    } else {
      const route = await resolveRoute(body.pickupLat, body.pickupLng, body.dropLat, body.dropLng);
      const pricing = calculateFare({
        distanceKm: route.distanceKm,
        count: body.count,
        slot: body.slot,
        returnTiffin: body.returnTiffin,
      });
      amountRupees = pricing.total;
    }

    const order = await createRazorpayOrder({
      amountRupees,
      receipt: `tif_${Date.now()}`,
      notes: { planName: body.planName || 'single_booking' },
    });
    res.status(201).json(order);
  })
);

app.post(
  '/api/payments/razorpay/sandbox-pay',
  bookingLimiter,
  asyncHandler(async (req, res) => {
    const orderId = String(req.body?.orderId || '').trim();
    if (!orderId.startsWith('order_')) {
      throw new HttpError(400, 'Invalid Razorpay test order ID.', 'INVALID_ORDER_ID');
    }
    res.json(issueSandboxPayment(orderId));
  })
);

app.post(
  '/api/payments/razorpay/verify',
  bookingLimiter,
  asyncHandler(async (req, res) => {
    const body = validate(razorpayVerifySchema, req.body);
    const result = verifyRazorpaySignature(body);
    if (!result.valid) {
      await store.logSecurityAudit(null, 'PAYMENT_SIGNATURE_INVALID', 'warn', 'sender', clientIp(req), {
        orderId: body.orderId,
      });
      throw new HttpError(400, result.reason, 'INVALID_SIGNATURE');
    }
    res.json({ verified: true, orderId: body.orderId, paymentId: body.paymentId });
  })
);

// 14. Weekly & Monthly Subscription Engine (Skip-a-Day + Pause + Dispatch)
app.post(
  '/api/subscriptions',
  bookingLimiter,
  asyncHandler(async (req, res) => {
    const input = validate(createSubscriptionSchema, req.body);
    if (input.razorpayOrderId || input.razorpayPaymentId || input.razorpaySignature) {
      const check = verifyRazorpaySignature({
        orderId: input.razorpayOrderId,
        paymentId: input.razorpayPaymentId,
        signature: input.razorpaySignature,
      });
      if (!check.valid) {
        throw new HttpError(402, check.reason, 'PAYMENT_SIGNATURE_INVALID');
      }
    }
    const planMeta = SUBSCRIPTION_PLANS[input.planName];
    const result = await store.createSubscription(input, planMeta, clientIp(req));
    res.status(201).json(result);
  })
);

app.get(
  '/api/subscriptions/:token',
  asyncHandler(async (req, res) => {
    const sub = await store.resolveSubscriptionByToken(req.params.token);
    if (!sub) throw new HttpError(404, 'Subscription not found.', 'NOT_FOUND');
    res.json({ subscription: store._serializeSub(sub) });
  })
);

app.post(
  '/api/subscriptions/:token/skip',
  asyncHandler(async (req, res) => {
    const sub = await store.resolveSubscriptionByToken(req.params.token);
    if (!sub) throw new HttpError(404, 'Subscription not found.', 'NOT_FOUND');
    const body = validate(skipDaySchema, req.body);
    const result = await store.skipSubscriptionDay(sub, body.date);
    res.json(result);
  })
);

app.post(
  '/api/subscriptions/:token/pause',
  asyncHandler(async (req, res) => {
    const sub = await store.resolveSubscriptionByToken(req.params.token);
    if (!sub) throw new HttpError(404, 'Subscription not found.', 'NOT_FOUND');
    const subscription = await store.toggleSubscriptionPause(sub);
    res.json({ subscription });
  })
);

app.post(
  '/api/subscriptions/:token/dispatch',
  bookingLimiter,
  asyncHandler(async (req, res) => {
    const sub = await store.resolveSubscriptionByToken(req.params.token);
    if (!sub) throw new HttpError(404, 'Subscription not found.', 'NOT_FOUND');
    const targetDate = String(req.body?.date || new Date(Date.now() + 86_400_000).toISOString().slice(0, 10));
    if ((sub.skippedDates || []).includes(targetDate)) {
      throw new HttpError(409, `${targetDate} is marked as skipped on this subscription.`, 'DATE_SKIPPED');
    }
    const updatedSub = await store.consumeSubscriptionCredit(sub);
    const route = await resolveRoute(sub.pickupLat, sub.pickupLng, sub.dropLat, sub.dropLng);
    const pricing = calculateFare({
      distanceKm: route.distanceKm,
      count: sub.count,
      slot: sub.slot,
      isBatched: true,
      returnTiffin: sub.returnTiffin,
    });
    const result = await store.createBooking(
      {
        pickupAddress: sub.pickupAddress,
        pickupDetails: sub.pickupDetails,
        pickupName: sub.pickupName,
        pickupPhone: sub.pickupPhone,
        pickupLat: sub.pickupLat,
        pickupLng: sub.pickupLng,
        dropAddress: sub.dropAddress,
        destinationName: sub.destinationName,
        recipientName: sub.recipientName,
        recipientPhone: sub.recipientPhone,
        dropLat: sub.dropLat,
        dropLng: sub.dropLng,
        date: targetDate,
        slot: sub.slot,
        count: sub.count,
        returnTiffin: sub.returnTiffin,
        returnSlot: sub.returnSlot || RETURN_SLOTS[0],
        subscriptionCode: sub.subCode,
        instructions: `Subscription ${sub.subCode} (${sub.planName})`,
      },
      route,
      pricing,
      clientIp(req)
    );
    res.status(201).json({
      subscription: updatedSub,
      booking: result.booking,
      tokens: result.tokens,
      demoOtps: result.demoOtps,
      batch: result.batch,
    });
  })
);

// 15. Live System Design & Ops telemetry (PII-free)
app.get(
  '/api/ops/overview',
  asyncHandler(async (req, res) => {
    const configuredKey = (process.env.OPS_DEMO_KEY || '').trim();
    if (configuredKey) {
      const provided = String(req.get('X-Ops-Key') || '');
      if (!safeCompareStrings(provided, configuredKey)) {
        throw new HttpError(401, 'Invalid operations key.', 'UNAUTHORIZED');
      }
    }
    const overview = await store.getOpsOverview(getRoutingHealth());
    res.json(overview);
  })
);

// Return JSON 404 for unknown API paths
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Serve built frontend
app.use(express.static(path.join(root, 'dist')));
app.get('*', (_req, res) => res.sendFile(path.join(root, 'dist', 'index.html')));

// Global error sanitizer (never leak stack traces or SQL internals)
app.use((err, req, res, _next) => {
  if (err instanceof HttpError) {
    return res.status(err.statusCode).json({
      error: err.message,
      code: err.code,
      details: err.meta,
      requestId: req.requestId,
    });
  }
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request payload is too large.', requestId: req.requestId });
  }
  console.error(
    JSON.stringify({
      ts: new Date().toISOString(),
      reqId: req.requestId,
      error: err?.message || 'Unhandled server error',
    })
  );
  return res.status(500).json({
    error: 'Unexpected server error. Please try again.',
    requestId: req.requestId,
  });
});

export { app, store, outboxTimer };

const isMainModule =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMainModule) {
  const port = Number(process.env.PORT) || 4000;
  app.listen(port, () => {
    console.log(`Swiggy Tiffin API listening on ${port} (mode: ${store.mode})`);
  });
}
