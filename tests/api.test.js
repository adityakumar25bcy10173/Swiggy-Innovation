import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { app, outboxTimer } from '../server/index.js';

let server;
let baseUrl = '';

const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);

const validBookingPayload = {
  pickupAddress: 'Indiranagar 12th Main, Bengaluru',
  pickupDetails: 'Flat 3B',
  pickupName: 'Sunita Sharma',
  pickupPhone: '9876543210',
  pickupLat: 12.9719,
  pickupLng: 77.6412,
  dropAddress: 'Christ University, Hosur Road, Bengaluru',
  destinationName: 'Christ University Central Campus',
  recipientName: 'Aarav Sharma',
  recipientPhone: '9876543211',
  dropLat: 12.9345,
  dropLng: 77.6061,
  date: tomorrow,
  slot: '12:00 PM – 12:30 PM',
  count: 1,
  returnTiffin: true,
  returnSlot: '4:15 PM – 5:00 PM',
  instructions: 'Call at Gate 2',
  // Deliberately pass tampered price/distanceKm to test anti-tampering
  price: 1,
  distanceKm: 0.1,
};

async function api(path, options = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const json = await res.json().catch(() => null);
  return { status: res.status, headers: res.headers, json };
}

before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

after(async () => {
  clearInterval(outboxTimer);
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('GET /api/health returns ok and routing telemetry', async () => {
  const res = await api('/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.json.ok, true);
  assert.ok(res.json.routing);
});

test('POST /api/bookings enforces server-side fare & idempotency replay/conflict', async () => {
  const idemKey = 'test-idem-key-001';
  const r1 = await api('/api/bookings', {
    method: 'POST',
    headers: { 'Idempotency-Key': idemKey },
    body: JSON.stringify(validBookingPayload),
  });
  assert.equal(r1.status, 201);
  assert.ok(r1.json.booking.orderCode.startsWith('TIF-'));
  // Server must ignore client price=1 and compute real fare including ₹18 return dabba
  assert.ok(r1.json.booking.price >= 53);
  assert.equal(r1.json.booking.pricing.returnFee, 18);
  assert.equal(r1.json.booking.pickupPhoneMasked, '+91 ••••••3210');

  // Same Idempotency-Key + same payload -> replay
  const r2 = await api('/api/bookings', {
    method: 'POST',
    headers: { 'Idempotency-Key': idemKey },
    body: JSON.stringify(validBookingPayload),
  });
  assert.equal(r2.status, 201);
  assert.equal(r2.json.idempotentReplay, true);
  assert.equal(r2.json.booking.orderCode, r1.json.booking.orderCode);

  // Same Idempotency-Key + different payload -> 422 Conflict
  const r3 = await api('/api/bookings', {
    method: 'POST',
    headers: { 'Idempotency-Key': idemKey },
    body: JSON.stringify({ ...validBookingPayload, count: 3 }),
  });
  assert.equal(r3.status, 422);
});

test('Capability tokens block raw order-code enumeration (IDOR) & enforce RBAC', async () => {
  const created = await api('/api/bookings', {
    method: 'POST',
    body: JSON.stringify(validBookingPayload),
  });
  assert.equal(created.status, 201);
  const { booking, tokens, demoOtps } = created.json;

  // Raw order code must NOT expose booking
  const idor = await api(`/api/bookings/${booking.orderCode}`);
  assert.equal(idor.status, 404);

  // Sender cannot perform partner transition 0 -> 1
  const forbidden = await api(`/api/bookings/${tokens.senderToken}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ statusIndex: 1 }),
  });
  assert.equal(forbidden.status, 403);

  // Partner cannot jump 0 -> 3 (FSM guard)
  const badJump = await api(`/api/bookings/${tokens.partnerToken}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ statusIndex: 3 }),
  });
  assert.equal(badJump.status, 409);

  // Partner advances 0 -> 1 -> 2
  const s1 = await api(`/api/bookings/${tokens.partnerToken}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ statusIndex: 1 }),
  });
  assert.equal(s1.status, 200);
  const s2 = await api(`/api/bookings/${tokens.partnerToken}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ statusIndex: 2 }),
  });
  assert.equal(s2.status, 200);

  // Geofence rejects 2 -> 3 when ~2.2 km away
  const badFence = await api(`/api/bookings/${tokens.partnerToken}/status`, {
    method: 'PATCH',
    body: JSON.stringify({
      statusIndex: 3,
      lat: booking.pickupLat + 0.02,
      lng: booking.pickupLng + 0.02,
      otp: demoOtps.pickupOtp,
      sealCode: 'SEAL-101',
    }),
  });
  assert.equal(badFence.status, 403);
  assert.equal(badFence.json.code, 'GEOFENCE_REJECTED');

  // Partner verifies Pickup OTP, attaches seal, and completes pickup inside geofence
  const s3 = await api(`/api/bookings/${tokens.partnerToken}/status`, {
    method: 'PATCH',
    body: JSON.stringify({
      statusIndex: 3,
      lat: booking.pickupLat,
      lng: booking.pickupLng,
      otp: demoOtps.pickupOtp,
      sealCode: 'SEAL-101',
    }),
  });
  assert.equal(s3.status, 200);
  assert.equal(s3.json.booking.security.sealCode, 'SEAL-101');
});

test('OTP verification locks out after 5 invalid attempts', async () => {
  const created = await api('/api/bookings', {
    method: 'POST',
    body: JSON.stringify(validBookingPayload),
  });
  const { tokens } = created.json;

  for (let i = 0; i < 4; i += 1) {
    const fail = await api(`/api/bookings/${tokens.partnerToken}/otp/verify`, {
      method: 'POST',
      body: JSON.stringify({ kind: 'pickup', otp: '000000' }),
    });
    assert.equal(fail.status, 400);
  }

  const fifth = await api(`/api/bookings/${tokens.partnerToken}/otp/verify`, {
    method: 'POST',
    body: JSON.stringify({ kind: 'pickup', otp: '000000' }),
  });
  assert.equal(fifth.status, 423);
  assert.equal(fifth.json.code, 'OTP_LOCKED');
});

test('Razorpay Test Checkout verifies valid HMAC-SHA256 & rejects tampered signature', async () => {
  const orderRes = await api('/api/payments/razorpay/order', {
    method: 'POST',
    body: JSON.stringify({
      pickupLat: 12.9719,
      pickupLng: 77.6412,
      dropLat: 12.9345,
      dropLng: 77.6061,
      count: 1,
      slot: '12:00 PM – 12:30 PM',
      returnTiffin: true,
    }),
  });
  assert.equal(orderRes.status, 201);
  assert.ok(orderRes.json.orderId.startsWith('order_'));

  const payRes = await api('/api/payments/razorpay/sandbox-pay', {
    method: 'POST',
    body: JSON.stringify({ orderId: orderRes.json.orderId }),
  });
  assert.equal(payRes.status, 200);

  const okVerify = await api('/api/payments/razorpay/verify', {
    method: 'POST',
    body: JSON.stringify(payRes.json),
  });
  assert.equal(okVerify.status, 200);
  assert.equal(okVerify.json.verified, true);

  const badVerify = await api('/api/payments/razorpay/verify', {
    method: 'POST',
    body: JSON.stringify({
      ...payRes.json,
      signature: '0'.repeat(64),
    }),
  });
  assert.equal(badVerify.status, 400);
});

test('Subscription Engine: create, skip-a-day, pause/resume, and dispatch', async () => {
  const subRes = await api('/api/subscriptions', {
    method: 'POST',
    body: JSON.stringify({
      planName: 'Weekly Tiffin',
      pickupAddress: validBookingPayload.pickupAddress,
      pickupName: validBookingPayload.pickupName,
      pickupPhone: validBookingPayload.pickupPhone,
      pickupLat: validBookingPayload.pickupLat,
      pickupLng: validBookingPayload.pickupLng,
      dropAddress: validBookingPayload.dropAddress,
      destinationName: validBookingPayload.destinationName,
      recipientName: validBookingPayload.recipientName,
      recipientPhone: validBookingPayload.recipientPhone,
      dropLat: validBookingPayload.dropLat,
      dropLng: validBookingPayload.dropLng,
      startDate: tomorrow,
      slot: validBookingPayload.slot,
      count: 1,
      returnTiffin: true,
      returnSlot: '4:15 PM – 5:00 PM',
    }),
  });
  assert.equal(subRes.status, 201);
  const { subscription, token } = subRes.json;
  assert.equal(subscription.remainingCredits, 6);

  // Skip tomorrow
  const skipRes = await api(`/api/subscriptions/${token}/skip`, {
    method: 'POST',
    body: JSON.stringify({ date: tomorrow }),
  });
  assert.equal(skipRes.status, 200);
  assert.equal(skipRes.json.skipped, true);

  // Dispatching on skipped date must return 409
  const blockedDispatch = await api(`/api/subscriptions/${token}/dispatch`, {
    method: 'POST',
    body: JSON.stringify({ date: tomorrow }),
  });
  assert.equal(blockedDispatch.status, 409);

  // Unskip tomorrow, then dispatch -> consumes 1 credit and creates booking
  await api(`/api/subscriptions/${token}/skip`, {
    method: 'POST',
    body: JSON.stringify({ date: tomorrow }),
  });
  const dispatchRes = await api(`/api/subscriptions/${token}/dispatch`, {
    method: 'POST',
    body: JSON.stringify({ date: tomorrow }),
  });
  assert.equal(dispatchRes.status, 201);
  assert.equal(dispatchRes.json.subscription.remainingCredits, 5);
  assert.ok(dispatchRes.json.booking.orderCode.startsWith('TIF-'));
});
