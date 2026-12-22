import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import {
  ALLOWED_TRANSITIONS,
  GEOFENCE_RADIUS_METERS,
  MAX_OTP_ATTEMPTS,
  OTP_LOCK_MINUTES,
  OTP_TTL_HOURS,
  SEED_PARTNERS,
  SLOT_MAX_CAPACITY,
  SLOTS,
  STAGE_KEYS,
  STAGES,
  THERMAL_SLA_MINUTES,
  TRANSITION_ROLES,
} from './constants.js';
import {
  buildCorridorKey,
  checkGeofence,
  encodeGeohash,
  haversineKm,
} from './geo.js';
import { eventHub } from './events.js';
import {
  generateCapabilityToken,
  generateOrderCode,
  generateOtp,
  hashOtp,
  hashToken,
  maskPhone,
  sanitizeText,
  verifyOtpHash,
} from './security.js';

export class HttpError extends Error {
  constructor(statusCode, message, code = 'ERROR', meta = undefined) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.meta = meta;
  }
}

function nowIso() {
  return new Date().toISOString();
}

function computeThermalSla(collectedAt, deadlineAt, statusIndex) {
  if (!collectedAt) {
    return {
      active: false,
      windowMinutes: THERMAL_SLA_MINUTES,
      state: 'waiting',
      elapsedMinutes: 0,
      remainingMinutes: THERMAL_SLA_MINUTES,
      collectedAt: null,
      deadlineAt: null,
    };
  }
  const startMs = new Date(collectedAt).getTime();
  const endMs = statusIndex === 5 ? startMs : Date.now();
  const deadlineMs = deadlineAt
    ? new Date(deadlineAt).getTime()
    : startMs + THERMAL_SLA_MINUTES * 60_000;
  const elapsedMinutes = Math.max(0, Math.floor((endMs - startMs) / 60_000));
  const remainingMinutes = Math.max(0, Math.ceil((deadlineMs - Date.now()) / 60_000));
  let state = 'healthy';
  if (statusIndex === 5) {
    state = 'completed';
  } else if (remainingMinutes <= 0) {
    state = 'breached';
  } else if (remainingMinutes <= 15) {
    state = 'watch';
  }
  return {
    active: statusIndex >= 3 && statusIndex < 5,
    windowMinutes: THERMAL_SLA_MINUTES,
    state,
    elapsedMinutes,
    remainingMinutes,
    collectedAt,
    deadlineAt: new Date(deadlineMs).toISOString(),
  };
}

function mapPgRow(r) {
  if (!r) return null;
  return {
    id: r.id,
    orderCode: r.order_code,
    pickupAddress: r.pickup_address,
    pickupDetails: r.pickup_details || '',
    pickupName: r.pickup_name,
    pickupPhone: r.pickup_phone,
    pickupLat: Number(r.pickup_lat),
    pickupLng: Number(r.pickup_lng),
    dropAddress: r.drop_address,
    destinationName: r.destination_name,
    recipientName: r.recipient_name,
    recipientPhone: r.recipient_phone,
    dropLat: Number(r.drop_lat),
    dropLng: Number(r.drop_lng),
    date: r.delivery_date instanceof Date ? r.delivery_date.toISOString().slice(0, 10) : String(r.delivery_date).slice(0, 10),
    slot: r.delivery_slot,
    count: Number(r.tiffin_count),
    instructions: r.instructions || '',
    distanceKm: Number(r.distance_km),
    durationMin: Number(r.duration_min || 22),
    routeSource: r.route_source || 'fallback',
    routePolyline: Array.isArray(r.route_polyline) ? r.route_polyline : [],
    pickupGeohash: r.pickup_geohash || 'tdr1y',
    dropGeohash: r.drop_geohash || 'tdr1v',
    batchCode: r.batch_code || null,
    partnerId: r.partner_id || null,
    partnerName: r.partner_name || null,
    partnerRating: r.partner_rating ? Number(r.partner_rating) : null,
    partnerVehicle: r.partner_vehicle || null,
    partnerLat: r.partner_lat !== null && r.partner_lat !== undefined ? Number(r.partner_lat) : null,
    partnerLng: r.partner_lng !== null && r.partner_lng !== undefined ? Number(r.partner_lng) : null,
    senderTokenHash: r.sender_token_hash,
    recipientTokenHash: r.recipient_token_hash,
    partnerTokenHash: r.partner_token_hash,
    pickupOtpHash: r.pickup_otp_hash,
    pickupOtpSalt: r.pickup_otp_salt,
    pickupOtpAttempts: Number(r.pickup_otp_attempts || 0),
    pickupOtpVerified: Boolean(r.pickup_otp_verified),
    pickupOtpLockedUntil: r.pickup_otp_locked_until ? new Date(r.pickup_otp_locked_until).toISOString() : null,
    pickupOtpExpiresAt: r.pickup_otp_expires_at ? new Date(r.pickup_otp_expires_at).toISOString() : null,
    dropOtpHash: r.drop_otp_hash,
    dropOtpSalt: r.drop_otp_salt,
    dropOtpAttempts: Number(r.drop_otp_attempts || 0),
    dropOtpVerified: Boolean(r.drop_otp_verified),
    dropOtpLockedUntil: r.drop_otp_locked_until ? new Date(r.drop_otp_locked_until).toISOString() : null,
    dropOtpExpiresAt: r.drop_otp_expires_at ? new Date(r.drop_otp_expires_at).toISOString() : null,
    sealCode: r.seal_code || null,
    sealConfirmedByRecipient: Boolean(r.seal_confirmed_by_recipient),
    collectedAt: r.collected_at ? new Date(r.collected_at).toISOString() : null,
    slaDeadlineAt: r.sla_deadline_at ? new Date(r.sla_deadline_at).toISOString() : null,
    deliveredAt: r.delivered_at ? new Date(r.delivered_at).toISOString() : null,
    cancelledAt: r.cancelled_at ? new Date(r.cancelled_at).toISOString() : null,
    cancellationReason: r.cancellation_reason || null,
    sosActive: Boolean(r.sos_active),
    sosTriggeredAt: r.sos_triggered_at ? new Date(r.sos_triggered_at).toISOString() : null,
    baseFee: Number(r.base_fee_rupees || 35),
    distanceFee: Number(r.distance_fee_rupees || 0),
    extraTiffinFee: Number(r.extra_tiffin_fee_rupees || 0),
    returnFee: Number(r.return_fee_rupees || 0),
    surgeFee: Number(r.surge_fee_rupees || 0),
    batchDiscount: Number(r.batch_discount_rupees || 0),
    returnTiffin: Boolean(r.return_tiffin),
    returnSlot: r.return_slot || '',
    subscriptionCode: r.subscription_code || null,
    paymentStatus: r.payment_status || 'pay_on_delivery',
    razorpayOrderId: r.razorpay_order_id || null,
    razorpayPaymentId: r.razorpay_payment_id || null,
    price: Number(r.price_rupees),
    statusIndex: Number(r.status_index),
    version: Number(r.version || 1),
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : nowIso(),
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : nowIso(),
  };
}

export class TiffinStore {
  constructor(pool, rootDir) {
    this.pool = pool;
    this.rootDir = rootDir;
    this.mode = pool ? 'postgres' : 'demo';

    // In-memory demo store (mirrors PostgreSQL tables cleanly)
    this.mem = {
      bookings: new Map(), // id -> booking
      subscriptions: new Map(), // id -> subscription
      partners: new Map(), // id -> partner
      batches: new Map(), // batchCode -> batch
      slots: new Map(), // key -> { booked, max }
      events: [], // delivery_events
      idempotency: new Map(), // key -> { requestHash, statusCode, responseJson, expiresAt }
      outbox: [], // outbox_events
      audit: [], // security_audit_logs
      nextEventId: 1,
      nextOutboxId: 1,
      nextAuditId: 1,
    };
  }

  async init() {
    if (this.pool) {
      const schemaSql = await readFile(path.join(this.rootDir, 'server', 'schema.sql'), 'utf8');
      await this.pool.query(schemaSql);
      for (const p of SEED_PARTNERS) {
        await this.pool.query(
          `INSERT INTO partners (code, name, rating, vehicle, lat, lng, is_available)
           VALUES ($1, $2, $3, $4, $5, $6, true)
           ON CONFLICT (code) DO NOTHING`,
          [p.code, p.name, p.rating, p.vehicle, p.lat, p.lng]
        );
      }
      return;
    }

    for (const p of SEED_PARTNERS) {
      const id = randomUUID();
      this.mem.partners.set(id, {
        id,
        ...p,
        isAvailable: true,
        updatedAt: nowIso(),
      });
    }
  }

  async ping() {
    if (!this.pool) return { ok: true, database: 'demo mode (in-memory)' };
    await this.pool.query('SELECT 1');
    return { ok: true, database: 'connected (postgresql)' };
  }

  serializeBooking(record, role, events = [], batch = null) {
    const allowedNextStatuses = (ALLOWED_TRANSITIONS[record.statusIndex] || []).filter((to) => {
      const key = `${record.statusIndex}->${to}`;
      return (TRANSITION_ROLES[key] || []).includes(role);
    });

    const isOtpLocked = (lockedUntil) =>
      Boolean(lockedUntil && new Date(lockedUntil).getTime() > Date.now());

    return {
      orderCode: record.orderCode,
      role,
      statusIndex: record.statusIndex,
      status: STAGES[record.statusIndex],
      statusKey: STAGE_KEYS[record.statusIndex],
      allowedNextStatuses,
      pickupAddress: role === 'recipient' ? record.pickupAddress.split(',').slice(-2).join(',').trim() || 'Home kitchen' : record.pickupAddress,
      pickupDetails: role === 'recipient' ? '' : record.pickupDetails,
      pickupName: record.pickupName,
      pickupPhoneMasked: maskPhone(record.pickupPhone),
      pickupLat: record.pickupLat,
      pickupLng: record.pickupLng,
      pickupGeohash: record.pickupGeohash,
      destinationName: record.destinationName,
      dropAddress: record.dropAddress,
      recipientName: record.recipientName,
      recipientPhoneMasked: maskPhone(record.recipientPhone),
      dropLat: record.dropLat,
      dropLng: record.dropLng,
      dropGeohash: record.dropGeohash,
      date: record.date,
      slot: record.slot,
      count: record.count,
      returnTiffin: Boolean(record.returnTiffin),
      returnSlot: record.returnSlot || '',
      subscriptionCode: record.subscriptionCode || null,
      paymentStatus: record.paymentStatus || 'pay_on_delivery',
      razorpayOrderId: record.razorpayOrderId || null,
      instructions: record.instructions,
      distanceKm: record.distanceKm,
      durationMin: record.durationMin,
      routeSource: record.routeSource,
      routePolyline: record.routePolyline,
      pricing: {
        baseFee: record.baseFee,
        distanceFee: record.distanceFee,
        extraTiffinFee: record.extraTiffinFee,
        returnFee: record.returnFee || 0,
        surgeFee: record.surgeFee,
        batchDiscount: record.batchDiscount,
        total: record.price,
      },
      price: record.price,
      partner: record.partnerName
        ? {
            name: record.partnerName,
            rating: record.partnerRating || 4.9,
            vehicle: record.partnerVehicle || 'EV Scooter',
            lat: record.partnerLat ?? record.pickupLat,
            lng: record.partnerLng ?? record.pickupLng,
          }
        : null,
      batch: batch
        ? {
            batchCode: batch.batchCode,
            orderCount: batch.orderCount,
            maxOrders: batch.maxOrders,
            pickupCell: batch.pickupCell,
            dropCell: batch.dropCell,
            status: batch.status,
          }
        : record.batchCode
          ? {
              batchCode: record.batchCode,
              orderCount: 1,
              maxOrders: 5,
              pickupCell: record.pickupGeohash.slice(0, 5),
              dropCell: record.dropGeohash.slice(0, 5),
              status: 'forming',
            }
          : null,
      security: {
        pickupOtpVerified: record.pickupOtpVerified,
        pickupOtpLocked: isOtpLocked(record.pickupOtpLockedUntil),
        pickupOtpAttemptsLeft: Math.max(0, MAX_OTP_ATTEMPTS - record.pickupOtpAttempts),
        dropOtpVerified: record.dropOtpVerified,
        dropOtpLocked: isOtpLocked(record.dropOtpLockedUntil),
        dropOtpAttemptsLeft: Math.max(0, MAX_OTP_ATTEMPTS - record.dropOtpAttempts),
        sealCode: record.sealCode,
        sealConfirmedByRecipient: record.sealConfirmedByRecipient,
        geofenceRadiusMeters: GEOFENCE_RADIUS_METERS,
        sosActive: record.sosActive,
        sosTriggeredAt: record.sosTriggeredAt,
      },
      thermalSla: computeThermalSla(record.collectedAt, record.slaDeadlineAt, record.statusIndex),
      cancellationReason: record.cancellationReason,
      deliveredAt: record.deliveredAt,
      cancelledAt: record.cancelledAt,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      version: record.version,
      events: events.map((ev) => ({
        id: ev.id,
        fromStatus: ev.fromStatus,
        toStatus: ev.toStatus,
        stageLabel: STAGES[ev.toStatus] || 'Unknown',
        actorRole: ev.actorRole,
        note: ev.note,
        lat: ev.lat,
        lng: ev.lng,
        createdAt: ev.createdAt,
      })),
    };
  }

  async getIdempotency(key) {
    if (!key) return null;
    if (this.pool) {
      const q = await this.pool.query(
        `SELECT key, request_hash, status_code, response_json, expires_at
         FROM idempotency_keys WHERE key = $1`,
        [key]
      );
      if (!q.rowCount) return null;
      const row = q.rows[0];
      if (new Date(row.expires_at).getTime() < Date.now()) {
        await this.pool.query('DELETE FROM idempotency_keys WHERE key = $1', [key]);
        return null;
      }
      return {
        requestHash: row.request_hash,
        statusCode: row.status_code,
        responseJson: row.response_json,
      };
    }

    const entry = this.mem.idempotency.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.mem.idempotency.delete(key);
      return null;
    }
    return entry;
  }

  async saveIdempotency(key, requestHash, statusCode, responseJson) {
    if (!key) return;
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    if (this.pool) {
      await this.pool.query(
        `INSERT INTO idempotency_keys (key, request_hash, status_code, response_json, expires_at)
         VALUES ($1, $2, $3, $4::jsonb, $5)
         ON CONFLICT (key) DO NOTHING`,
        [key, requestHash, statusCode, JSON.stringify(responseJson), expiresAt.toISOString()]
      );
      return;
    }
    this.mem.idempotency.set(key, {
      requestHash,
      statusCode,
      responseJson,
      expiresAt: expiresAt.getTime(),
    });
  }

  async getSlotAvailability(date, lat, lng) {
    const zoneKey = encodeGeohash(lat, lng, 4);
    const bookedMap = new Map();

    if (this.pool) {
      const q = await this.pool.query(
        `SELECT delivery_slot, booked_count, max_capacity
         FROM slot_capacity WHERE delivery_date = $1 AND zone_key = $2`,
        [date, zoneKey]
      );
      for (const r of q.rows) {
        bookedMap.set(r.delivery_slot, {
          booked: Number(r.booked_count),
          max: Number(r.max_capacity),
        });
      }
    } else {
      for (const slot of SLOTS) {
        const key = `${date}|${slot}|${zoneKey}`;
        const entry = this.mem.slots.get(key);
        if (entry) bookedMap.set(slot, entry);
      }
    }

    return {
      date,
      zoneKey,
      slots: SLOTS.map((slot) => {
        const entry = bookedMap.get(slot) || { booked: 0, max: SLOT_MAX_CAPACITY };
        const remaining = Math.max(0, entry.max - entry.booked);
        const pct = Math.round((entry.booked / entry.max) * 100);
        return {
          slot,
          booked: entry.booked,
          max: entry.max,
          remaining,
          fillPercent: pct,
          status: remaining === 0 ? 'full' : remaining <= 5 ? 'filling' : 'open',
        };
      }),
    };
  }

  async checkExistingBatch(date, slot, pickupLat, pickupLng, dropLat, dropLng) {
    const pHash = encodeGeohash(pickupLat, pickupLng, 6);
    const dHash = encodeGeohash(dropLat, dropLng, 6);
    const { batchCode } = buildCorridorKey(date, slot, pHash, dHash);

    if (this.pool) {
      const q = await this.pool.query(
        'SELECT order_count FROM route_batches WHERE batch_code = $1',
        [batchCode]
      );
      return q.rowCount ? Number(q.rows[0].order_count) : 0;
    }
    const existing = this.mem.batches.get(batchCode);
    return existing ? existing.orderCount : 0;
  }

  async createBooking(input, routeInfo, pricing, actorIp) {
    const orderCode = generateOrderCode();
    const pickupGeohash = encodeGeohash(input.pickupLat, input.pickupLng, 6);
    const dropGeohash = encodeGeohash(input.dropLat, input.dropLng, 6);
    const zoneKey = pickupGeohash.slice(0, 4);
    const corridor = buildCorridorKey(input.date, input.slot, pickupGeohash, dropGeohash);

    const senderToken = generateCapabilityToken();
    const recipientToken = generateCapabilityToken();
    const partnerToken = generateCapabilityToken();
    const senderTokenHash = hashToken(senderToken);
    const recipientTokenHash = hashToken(recipientToken);
    const partnerTokenHash = hashToken(partnerToken);

    const pickupOtp = generateOtp(6);
    const dropOtp = generateOtp(6);
    const pickupOtpHashed = hashOtp(pickupOtp);
    const dropOtpHashed = hashOtp(dropOtp);
    const otpExpiresAt = new Date(Date.now() + OTP_TTL_HOURS * 3600_000).toISOString();

    const clean = {
      pickupAddress: sanitizeText(input.pickupAddress, 220),
      pickupDetails: sanitizeText(input.pickupDetails || '', 160),
      pickupName: sanitizeText(input.pickupName, 80),
      pickupPhone: input.pickupPhone,
      dropAddress: sanitizeText(input.dropAddress, 220),
      destinationName: sanitizeText(input.destinationName, 120),
      recipientName: sanitizeText(input.recipientName, 80),
      recipientPhone: input.recipientPhone,
      instructions: sanitizeText(input.instructions || '', 240),
    };

    if (this.pool) {
      const client = await this.pool.connect();
      try {
        await client.query('BEGIN');

        await client.query(
          `INSERT INTO slot_capacity (delivery_date, delivery_slot, zone_key, booked_count, max_capacity)
           VALUES ($1, $2, $3, 0, $4)
           ON CONFLICT (delivery_date, delivery_slot, zone_key) DO NOTHING`,
          [input.date, input.slot, zoneKey, SLOT_MAX_CAPACITY]
        );
        const slotUpd = await client.query(
          `UPDATE slot_capacity
           SET booked_count = booked_count + $1
           WHERE delivery_date = $2 AND delivery_slot = $3 AND zone_key = $4
             AND booked_count + $1 <= max_capacity
           RETURNING booked_count, max_capacity`,
          [input.count, input.date, input.slot, zoneKey]
        );
        if (!slotUpd.rowCount) {
          throw new HttpError(409, 'This delivery slot is currently full. Please pick another time slot.', 'SLOT_FULL');
        }

        const batchQ = await client.query(
          `INSERT INTO route_batches (batch_code, delivery_date, delivery_slot, corridor_key, pickup_cell, drop_cell, order_count, max_orders, status)
           VALUES ($1, $2, $3, $4, $5, $6, 1, 5, 'forming')
           ON CONFLICT (batch_code) DO UPDATE SET
             order_count = route_batches.order_count + 1,
             status = CASE WHEN route_batches.order_count + 1 >= 2 THEN 'clustered' ELSE route_batches.status END
           RETURNING *`,
          [corridor.batchCode, input.date, input.slot, corridor.corridorKey, corridor.pickupCell, corridor.dropCell]
        );
        const batchRow = batchQ.rows[0];

        const ins = await client.query(
          `INSERT INTO bookings (
            order_code, pickup_address, pickup_details, pickup_name, pickup_phone,
            pickup_lat, pickup_lng, drop_address, destination_name, recipient_name, recipient_phone,
            drop_lat, drop_lng, delivery_date, delivery_slot, tiffin_count, instructions,
            distance_km, duration_min, route_source, route_polyline,
            pickup_geohash, drop_geohash, batch_code,
            sender_token_hash, recipient_token_hash, partner_token_hash,
            pickup_otp_hash, pickup_otp_salt, pickup_otp_expires_at,
            drop_otp_hash, drop_otp_salt, drop_otp_expires_at,
            base_fee_rupees, distance_fee_rupees, extra_tiffin_fee_rupees, return_fee_rupees, surge_fee_rupees, batch_discount_rupees,
            return_tiffin, return_slot, subscription_code, payment_status, razorpay_order_id, razorpay_payment_id,
            price_rupees, status_index
          ) VALUES (
            $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,
            $18,$19,$20,$21::jsonb,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,
            $34,$35,$36,$37,$38,$39,$40,$41,$42,$43,$44,$45,$46,0
          ) RETURNING *`,
          [
            orderCode, clean.pickupAddress, clean.pickupDetails, clean.pickupName, clean.pickupPhone,
            input.pickupLat, input.pickupLng, clean.dropAddress, clean.destinationName, clean.recipientName, clean.recipientPhone,
            input.dropLat, input.dropLng, input.date, input.slot, input.count, clean.instructions,
            routeInfo.distanceKm, routeInfo.durationMin, routeInfo.source, JSON.stringify(routeInfo.polyline),
            pickupGeohash, dropGeohash, corridor.batchCode,
            senderTokenHash, recipientTokenHash, partnerTokenHash,
            pickupOtpHashed.hash, pickupOtpHashed.salt, otpExpiresAt,
            dropOtpHashed.hash, dropOtpHashed.salt, otpExpiresAt,
            pricing.baseFee, pricing.distanceFee, pricing.extraTiffinFee, pricing.returnFee || 0, pricing.surgeFee, pricing.batchDiscount,
            Boolean(input.returnTiffin), input.returnTiffin ? (input.returnSlot || '') : '',
            input.subscriptionCode || null,
            input.razorpayPaymentId ? 'paid_razorpay_test' : 'pay_on_delivery',
            input.razorpayOrderId || null,
            input.razorpayPaymentId || null,
            pricing.total,
          ]
        );
        const record = mapPgRow(ins.rows[0]);

        await client.query(
          `INSERT INTO delivery_events (booking_id, order_code, from_status, to_status, actor_role, actor_id, lat, lng, note, ip_address)
           VALUES ($1, $2, NULL, 0, 'sender', 'sender', $3, $4, $5, $6)`,
          [record.id, record.orderCode, record.pickupLat, record.pickupLng, `Booking confirmed in batch ${corridor.batchCode}`, actorIp]
        );

        await client.query(
          `INSERT INTO outbox_events (event_type, aggregate_id, payload)
           VALUES ('BOOKING_CREATED', $1, $2::jsonb), ('NOTIFICATION_DISPATCH', $1, $3::jsonb)`,
          [
            record.orderCode,
            JSON.stringify({ orderCode: record.orderCode, batchCode: corridor.batchCode, slot: record.slot }),
            JSON.stringify({ channel: 'sms_demo', event: 'pickup_and_drop_otp_issued', orderCode: record.orderCode }),
          ]
        );

        await client.query(
          `INSERT INTO security_audit_logs (order_code, event_type, severity, actor_role, ip_address, detail)
           VALUES ($1, 'BOOKING_CREATED', 'info', 'sender', $2, $3::jsonb)`,
          [record.orderCode, actorIp, JSON.stringify({ routeSource: routeInfo.source, batchCode: corridor.batchCode })]
        );

        await client.query('COMMIT');

        const batch = {
          batchCode: batchRow.batch_code,
          orderCount: Number(batchRow.order_count),
          maxOrders: Number(batchRow.max_orders),
          pickupCell: batchRow.pickup_cell,
          dropCell: batchRow.drop_cell,
          status: batchRow.status,
        };
        const events = await this.getEvents(record.orderCode);
        eventHub.publish(record.orderCode, 'booking_created', { orderCode: record.orderCode, batchCode: batch.batchCode });

        return {
          record,
          booking: this.serializeBooking(record, 'sender', events, batch),
          tokens: { senderToken, recipientToken, partnerToken },
          demoOtps: { pickupOtp, dropOtp },
          batch,
        };
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    }

    // In-memory demo mode
    const slotKey = `${input.date}|${input.slot}|${zoneKey}`;
    const slotEntry = this.mem.slots.get(slotKey) || { booked: 0, max: SLOT_MAX_CAPACITY };
    if (slotEntry.booked + input.count > slotEntry.max) {
      throw new HttpError(409, 'This delivery slot is currently full. Please pick another time slot.', 'SLOT_FULL');
    }
    slotEntry.booked += input.count;
    this.mem.slots.set(slotKey, slotEntry);

    let batch = this.mem.batches.get(corridor.batchCode);
    if (!batch) {
      batch = {
        batchCode: corridor.batchCode,
        deliveryDate: input.date,
        deliverySlot: input.slot,
        corridorKey: corridor.corridorKey,
        pickupCell: corridor.pickupCell,
        dropCell: corridor.dropCell,
        partnerId: null,
        orderCount: 1,
        maxOrders: 5,
        status: 'forming',
        createdAt: nowIso(),
      };
    } else {
      batch.orderCount += 1;
      if (batch.orderCount >= 2) batch.status = 'clustered';
    }
    this.mem.batches.set(corridor.batchCode, batch);

    const record = {
      id: randomUUID(),
      orderCode,
      ...clean,
      pickupLat: input.pickupLat,
      pickupLng: input.pickupLng,
      dropLat: input.dropLat,
      dropLng: input.dropLng,
      date: input.date,
      slot: input.slot,
      count: input.count,
      returnTiffin: Boolean(input.returnTiffin),
      returnSlot: input.returnTiffin ? (input.returnSlot || '') : '',
      subscriptionCode: input.subscriptionCode || null,
      paymentStatus: input.razorpayPaymentId ? 'paid_razorpay_test' : 'pay_on_delivery',
      razorpayOrderId: input.razorpayOrderId || null,
      razorpayPaymentId: input.razorpayPaymentId || null,
      distanceKm: routeInfo.distanceKm,
      durationMin: routeInfo.durationMin,
      routeSource: routeInfo.source,
      routePolyline: routeInfo.polyline,
      pickupGeohash,
      dropGeohash,
      batchCode: corridor.batchCode,
      partnerId: null,
      partnerName: null,
      partnerRating: null,
      partnerVehicle: null,
      partnerLat: null,
      partnerLng: null,
      senderTokenHash,
      recipientTokenHash,
      partnerTokenHash,
      pickupOtpHash: pickupOtpHashed.hash,
      pickupOtpSalt: pickupOtpHashed.salt,
      pickupOtpAttempts: 0,
      pickupOtpVerified: false,
      pickupOtpLockedUntil: null,
      pickupOtpExpiresAt: otpExpiresAt,
      dropOtpHash: dropOtpHashed.hash,
      dropOtpSalt: dropOtpHashed.salt,
      dropOtpAttempts: 0,
      dropOtpVerified: false,
      dropOtpLockedUntil: null,
      dropOtpExpiresAt: otpExpiresAt,
      sealCode: null,
      sealConfirmedByRecipient: false,
      collectedAt: null,
      slaDeadlineAt: null,
      deliveredAt: null,
      cancelledAt: null,
      cancellationReason: null,
      sosActive: false,
      sosTriggeredAt: null,
      baseFee: pricing.baseFee,
      distanceFee: pricing.distanceFee,
      extraTiffinFee: pricing.extraTiffinFee,
      returnFee: pricing.returnFee || 0,
      surgeFee: pricing.surgeFee,
      batchDiscount: pricing.batchDiscount,
      price: pricing.total,
      statusIndex: 0,
      version: 1,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    this.mem.bookings.set(record.id, record);

    const ev = this._appendMemEvent(record, null, 0, 'sender', 'sender', record.pickupLat, record.pickupLng, `Booking confirmed in batch ${corridor.batchCode}`, actorIp);
    this._enqueueMemOutbox('BOOKING_CREATED', record.orderCode, { orderCode: record.orderCode, batchCode: corridor.batchCode, slot: record.slot });
    this._enqueueMemOutbox('NOTIFICATION_DISPATCH', record.orderCode, { channel: 'sms_demo', event: 'pickup_and_drop_otp_issued', orderCode: record.orderCode });
    this._appendMemAudit(record.orderCode, 'BOOKING_CREATED', 'info', 'sender', actorIp, { routeSource: routeInfo.source, batchCode: corridor.batchCode });
    eventHub.publish(record.orderCode, 'booking_created', { orderCode: record.orderCode, batchCode: batch.batchCode });

    return {
      record,
      booking: this.serializeBooking(record, 'sender', [ev], batch),
      tokens: { senderToken, recipientToken, partnerToken },
      demoOtps: { pickupOtp, dropOtp },
      batch,
    };
  }

  _appendMemEvent(record, fromStatus, toStatus, actorRole, actorId, lat, lng, note, ipAddress) {
    const ev = {
      id: this.mem.nextEventId++,
      bookingId: record.id,
      orderCode: record.orderCode,
      fromStatus,
      toStatus,
      actorRole,
      actorId,
      lat,
      lng,
      note: note || '',
      ipAddress: ipAddress || '',
      createdAt: nowIso(),
    };
    this.mem.events.push(ev);
    return ev;
  }

  _enqueueMemOutbox(eventType, aggregateId, payload) {
    this.mem.outbox.push({
      id: this.mem.nextOutboxId++,
      eventType,
      aggregateId,
      payload,
      status: 'pending',
      attempts: 0,
      lastError: null,
      createdAt: nowIso(),
      processedAt: null,
    });
  }

  _appendMemAudit(orderCode, eventType, severity, actorRole, ipAddress, detail) {
    this.mem.audit.unshift({
      id: this.mem.nextAuditId++,
      orderCode,
      eventType,
      severity,
      actorRole,
      ipAddress: ipAddress || '',
      detail: detail || {},
      createdAt: nowIso(),
    });
    if (this.mem.audit.length > 200) {
      this.mem.audit.length = 200;
    }
  }

  async logSecurityAudit(orderCode, eventType, severity, actorRole, ipAddress, detail = {}) {
    if (this.pool) {
      await this.pool.query(
        `INSERT INTO security_audit_logs (order_code, event_type, severity, actor_role, ip_address, detail)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
        [orderCode || null, eventType, severity, actorRole, ipAddress || '', JSON.stringify(detail)]
      );
      return;
    }
    this._appendMemAudit(orderCode || null, eventType, severity, actorRole, ipAddress, detail);
  }

  async getEvents(orderCode) {
    if (this.pool) {
      const q = await this.pool.query(
        `SELECT * FROM delivery_events WHERE order_code = $1 ORDER BY created_at ASC, id ASC`,
        [orderCode]
      );
      return q.rows.map((r) => ({
        id: Number(r.id),
        bookingId: r.booking_id,
        orderCode: r.order_code,
        fromStatus: r.from_status,
        toStatus: Number(r.to_status),
        actorRole: r.actor_role,
        actorId: r.actor_id,
        lat: r.lat !== null ? Number(r.lat) : null,
        lng: r.lng !== null ? Number(r.lng) : null,
        note: r.note || '',
        createdAt: new Date(r.created_at).toISOString(),
      }));
    }
    return this.mem.events.filter((e) => e.orderCode === orderCode);
  }

  async getBatch(batchCode) {
    if (!batchCode) return null;
    if (this.pool) {
      const q = await this.pool.query('SELECT * FROM route_batches WHERE batch_code = $1', [batchCode]);
      if (!q.rowCount) return null;
      const r = q.rows[0];
      return {
        batchCode: r.batch_code,
        orderCount: Number(r.order_count),
        maxOrders: Number(r.max_orders),
        pickupCell: r.pickup_cell,
        dropCell: r.drop_cell,
        status: r.status,
      };
    }
    return this.mem.batches.get(batchCode) || null;
  }

  async resolveByToken(rawToken) {
    if (!rawToken || rawToken.length < 16) return null;
    const tokenHash = hashToken(rawToken);

    if (this.pool) {
      const q = await this.pool.query(
        `SELECT * FROM bookings
         WHERE sender_token_hash = $1 OR recipient_token_hash = $1 OR partner_token_hash = $1
         LIMIT 1`,
        [tokenHash]
      );
      if (!q.rowCount) return null;
      const record = mapPgRow(q.rows[0]);
      const role =
        record.senderTokenHash === tokenHash
          ? 'sender'
          : record.recipientTokenHash === tokenHash
            ? 'recipient'
            : 'partner';
      return { record, role };
    }

    for (const record of this.mem.bookings.values()) {
      if (record.senderTokenHash === tokenHash) return { record, role: 'sender' };
      if (record.recipientTokenHash === tokenHash) return { record, role: 'recipient' };
      if (record.partnerTokenHash === tokenHash) return { record, role: 'partner' };
    }
    return null;
  }

  async verifyOtp(record, role, kind, otp, actorIp) {
    if (role !== 'partner') {
      await this.logSecurityAudit(record.orderCode, 'OTP_UNAUTHORIZED_ROLE', 'warn', role, actorIp, { kind });
      throw new HttpError(403, 'Only the assigned delivery partner can verify handoff OTPs.', 'FORBIDDEN');
    }

    const prefix = kind === 'pickup' ? 'pickupOtp' : 'dropOtp';
    const colPrefix = kind === 'pickup' ? 'pickup_otp' : 'drop_otp';
    const verified = record[`${prefix}Verified`];
    if (verified) return { ok: true, alreadyVerified: true };

    const lockedUntil = record[`${prefix}LockedUntil`];
    if (lockedUntil && new Date(lockedUntil).getTime() > Date.now()) {
      const waitMin = Math.ceil((new Date(lockedUntil).getTime() - Date.now()) / 60_000);
      throw new HttpError(423, `Too many failed OTP attempts. Locked for ${waitMin} min.`, 'OTP_LOCKED');
    }

    const expiresAt = record[`${prefix}ExpiresAt`];
    if (expiresAt && new Date(expiresAt).getTime() < Date.now()) {
      throw new HttpError(410, 'This OTP has expired.', 'OTP_EXPIRED');
    }

    const match = verifyOtpHash(otp, record[`${prefix}Salt`], record[`${prefix}Hash`]);
    if (!match) {
      const attempts = record[`${prefix}Attempts`] + 1;
      const shouldLock = attempts >= MAX_OTP_ATTEMPTS;
      const newLock = shouldLock ? new Date(Date.now() + OTP_LOCK_MINUTES * 60_000).toISOString() : null;

      if (this.pool) {
        await this.pool.query(
          `UPDATE bookings
           SET ${colPrefix}_attempts = $1, ${colPrefix}_locked_until = $2, updated_at = now()
           WHERE id = $3`,
          [attempts, newLock, record.id]
        );
      } else {
        record[`${prefix}Attempts`] = attempts;
        record[`${prefix}LockedUntil`] = newLock;
        record.updatedAt = nowIso();
      }

      await this.logSecurityAudit(
        record.orderCode,
        shouldLock ? 'OTP_LOCKED' : 'OTP_FAILED',
        shouldLock ? 'critical' : 'warn',
        role,
        actorIp,
        { kind, attempts }
      );

      if (shouldLock) {
        throw new HttpError(423, `OTP locked for ${OTP_LOCK_MINUTES} minutes after ${MAX_OTP_ATTEMPTS} invalid tries.`, 'OTP_LOCKED');
      }
      throw new HttpError(
        400,
        `Incorrect ${kind} OTP. ${MAX_OTP_ATTEMPTS - attempts} attempt(s) remaining.`,
        'OTP_INVALID',
        { remainingAttempts: MAX_OTP_ATTEMPTS - attempts }
      );
    }

    if (this.pool) {
      await this.pool.query(
        `UPDATE bookings
         SET ${colPrefix}_verified = true, ${colPrefix}_attempts = 0, ${colPrefix}_locked_until = NULL, updated_at = now()
         WHERE id = $1`,
        [record.id]
      );
    } else {
      record[`${prefix}Verified`] = true;
      record[`${prefix}Attempts`] = 0;
      record[`${prefix}LockedUntil`] = null;
      record.updatedAt = nowIso();
    }

    await this.logSecurityAudit(record.orderCode, 'OTP_VERIFIED', 'info', role, actorIp, { kind });
    eventHub.publish(record.orderCode, 'otp_verified', { kind });
    return { ok: true };
  }

  async _pickNearestPartner(pickupLat, pickupLng) {
    let partners = [];
    if (this.pool) {
      const q = await this.pool.query('SELECT * FROM partners WHERE is_available = true');
      partners = q.rows.map((r) => ({
        id: r.id,
        name: r.name,
        rating: Number(r.rating),
        vehicle: r.vehicle,
        lat: Number(r.lat),
        lng: Number(r.lng),
      }));
    } else {
      partners = [...this.mem.partners.values()].filter((p) => p.isAvailable);
    }
    if (!partners.length) {
      return {
        id: null,
        name: 'Ravi K.',
        rating: 4.9,
        vehicle: 'EV Scooter',
        lat: pickupLat + 0.008,
        lng: pickupLng - 0.008,
      };
    }
    partners.sort(
      (a, b) =>
        haversineKm(a.lat, a.lng, pickupLat, pickupLng) -
        haversineKm(b.lat, b.lng, pickupLat, pickupLng)
    );
    return partners[0];
  }

  async transitionStatus(record, role, payload, actorIp) {
    const from = record.statusIndex;
    const to = payload.statusIndex;

    if (!ALLOWED_TRANSITIONS[from]?.includes(to)) {
      await this.logSecurityAudit(record.orderCode, 'INVALID_TRANSITION', 'warn', role, actorIp, { from, to });
      throw new HttpError(
        409,
        `Invalid stage transition: cannot move from "${STAGES[from]}" to "${STAGES[to]}".`,
        'INVALID_TRANSITION'
      );
    }

    const allowedRoles = TRANSITION_ROLES[`${from}->${to}`] || [];
    if (!allowedRoles.includes(role)) {
      await this.logSecurityAudit(record.orderCode, 'UNAUTHORIZED_TRANSITION', 'warn', role, actorIp, { from, to });
      throw new HttpError(
        403,
        `Role "${role}" is not permitted to transition this order to "${STAGES[to]}".`,
        'FORBIDDEN'
      );
    }

    let partner = null;
    let sealCode = record.sealCode;
    let collectedAt = record.collectedAt;
    let slaDeadlineAt = record.slaDeadlineAt;
    let deliveredAt = record.deliveredAt;
    let cancelledAt = record.cancelledAt;
    let cancellationReason = record.cancellationReason;
    let note = sanitizeText(payload.note || '', 160);
    let actorLat = payload.lat ?? record.partnerLat ?? record.pickupLat;
    let actorLng = payload.lng ?? record.partnerLng ?? record.pickupLng;

    // Atomic partner assignment (0 -> 1)
    if (from === 0 && to === 1) {
      partner = await this._pickNearestPartner(record.pickupLat, record.pickupLng);
      actorLat = partner.lat;
      actorLng = partner.lng;
      const distKm = haversineKm(partner.lat, partner.lng, record.pickupLat, record.pickupLng).toFixed(1);
      note = note || `Assigned nearest partner ${partner.name} (${distKm} km away)`;
    }

    // Pickup handoff guards (2 -> 3): Geofence + Pickup OTP + Seal Code
    if (from === 2 && to === 3) {
      if (payload.otp && !record.pickupOtpVerified) {
        await this.verifyOtp(record, role, 'pickup', payload.otp, actorIp);
        record.pickupOtpVerified = true;
      }
      const fence = checkGeofence(actorLat, actorLng, record.pickupLat, record.pickupLng, GEOFENCE_RADIUS_METERS);
      if (!fence.allowed) {
        await this.logSecurityAudit(record.orderCode, 'GEOFENCE_REJECTED', 'warn', role, actorIp, {
          stage: 'pickup',
          distanceMeters: fence.distanceMeters,
          radiusMeters: fence.radiusMeters,
        });
        throw new HttpError(
          403,
          `Geofence check failed: partner is ${fence.distanceMeters} m from pickup (must be within ${fence.radiusMeters} m).`,
          'GEOFENCE_REJECTED',
          fence
        );
      }
      if (!record.pickupOtpVerified) {
        throw new HttpError(403, 'Verify the sender\'s 6-digit Pickup OTP before marking Tiffin collected.', 'PICKUP_OTP_REQUIRED');
      }
      sealCode = sanitizeText(payload.sealCode || record.sealCode || '', 24).toUpperCase();
      if (!sealCode) {
        throw new HttpError(400, 'Enter the tamper-evident seal code attached to the tiffin box.', 'SEAL_REQUIRED');
      }
      collectedAt = nowIso();
      slaDeadlineAt = new Date(Date.now() + THERMAL_SLA_MINUTES * 60_000).toISOString();
      note = note || `Pickup OTP verified · Seal ${sealCode} attached (${fence.distanceMeters} m)`;
    }

    // Delivery handoff guards (4 -> 5): Geofence + Drop OTP
    if (from === 4 && to === 5) {
      if (payload.otp && !record.dropOtpVerified) {
        await this.verifyOtp(record, role, 'drop', payload.otp, actorIp);
        record.dropOtpVerified = true;
      }
      const fence = checkGeofence(actorLat, actorLng, record.dropLat, record.dropLng, GEOFENCE_RADIUS_METERS);
      if (!fence.allowed) {
        await this.logSecurityAudit(record.orderCode, 'GEOFENCE_REJECTED', 'warn', role, actorIp, {
          stage: 'drop',
          distanceMeters: fence.distanceMeters,
          radiusMeters: fence.radiusMeters,
        });
        throw new HttpError(
          403,
          `Geofence check failed: partner is ${fence.distanceMeters} m from campus gate (must be within ${fence.radiusMeters} m).`,
          'GEOFENCE_REJECTED',
          fence
        );
      }
      if (!record.dropOtpVerified) {
        throw new HttpError(403, 'Verify the recipient\'s 6-digit Delivery OTP to complete handoff.', 'DROP_OTP_REQUIRED');
      }
      deliveredAt = nowIso();
      note = note || `Drop OTP verified · Handed over (${fence.distanceMeters} m)`;
    }

    if (to === 6) {
      cancelledAt = nowIso();
      cancellationReason = sanitizeText(payload.reason || 'Cancelled by sender', 160);
      note = note || cancellationReason;
    }

    if (to === 2) {
      note = note || 'Partner heading toward home kitchen';
    }
    if (to === 4) {
      note = note || 'Departed pickup · Thermal SLA clock active';
    }

    let updated;
    if (this.pool) {
      const client = await this.pool.connect();
      try {
        await client.query('BEGIN');
        const q = await client.query(
          `UPDATE bookings
           SET status_index = $1,
               partner_id = COALESCE($2, partner_id),
               partner_name = COALESCE($3, partner_name),
               partner_rating = COALESCE($4, partner_rating),
               partner_vehicle = COALESCE($5, partner_vehicle),
               partner_lat = $6,
               partner_lng = $7,
               seal_code = $8,
               collected_at = $9,
               sla_deadline_at = $10,
               delivered_at = $11,
               cancelled_at = $12,
               cancellation_reason = $13,
               version = version + 1,
               updated_at = now()
           WHERE id = $14 AND version = $15
           RETURNING *`,
          [
            to,
            partner?.id || null,
            partner?.name || null,
            partner?.rating || null,
            partner?.vehicle || null,
            actorLat,
            actorLng,
            sealCode,
            collectedAt,
            slaDeadlineAt,
            deliveredAt,
            cancelledAt,
            cancellationReason,
            record.id,
            record.version,
          ]
        );
        if (!q.rowCount) {
          throw new HttpError(409, 'Concurrent modification detected. Please refresh and retry.', 'VERSION_CONFLICT');
        }
        updated = mapPgRow(q.rows[0]);

        if (partner?.id && updated.batchCode) {
          await client.query(
            `UPDATE route_batches SET partner_id = COALESCE(partner_id, $1) WHERE batch_code = $2`,
            [partner.id, updated.batchCode]
          );
        }

        if (to === 6) {
          const zoneKey = updated.pickupGeohash.slice(0, 4);
          await client.query(
            `UPDATE slot_capacity
             SET booked_count = GREATEST(0, booked_count - $1)
             WHERE delivery_date = $2 AND delivery_slot = $3 AND zone_key = $4`,
            [updated.count, updated.date, updated.slot, zoneKey]
          );
          if (updated.batchCode) {
            await client.query(
              `UPDATE route_batches SET order_count = GREATEST(0, order_count - 1) WHERE batch_code = $1`,
              [updated.batchCode]
            );
          }
        }

        await client.query(
          `INSERT INTO delivery_events (booking_id, order_code, from_status, to_status, actor_role, actor_id, lat, lng, note, ip_address)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [updated.id, updated.orderCode, from, to, role, role, actorLat, actorLng, note, actorIp]
        );

        await client.query(
          `INSERT INTO outbox_events (event_type, aggregate_id, payload)
           VALUES ($1, $2, $3::jsonb)`,
          [
            to === 1 ? 'PARTNER_ASSIGNED' : to === 5 ? 'DELIVERY_COMPLETED' : to === 6 ? 'BOOKING_CANCELLED' : 'STATUS_CHANGED',
            updated.orderCode,
            JSON.stringify({ from, to, status: STAGES[to], sealCode }),
          ]
        );

        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    } else {
      record.statusIndex = to;
      if (partner) {
        record.partnerId = partner.id;
        record.partnerName = partner.name;
        record.partnerRating = partner.rating;
        record.partnerVehicle = partner.vehicle;
        if (record.batchCode) {
          const b = this.mem.batches.get(record.batchCode);
          if (b && !b.partnerId) b.partnerId = partner.id;
        }
      }
      record.partnerLat = actorLat;
      record.partnerLng = actorLng;
      record.sealCode = sealCode;
      record.collectedAt = collectedAt;
      record.slaDeadlineAt = slaDeadlineAt;
      record.deliveredAt = deliveredAt;
      record.cancelledAt = cancelledAt;
      record.cancellationReason = cancellationReason;
      record.version += 1;
      record.updatedAt = nowIso();
      updated = record;

      if (to === 6) {
        const zoneKey = updated.pickupGeohash.slice(0, 4);
        const sKey = `${updated.date}|${updated.slot}|${zoneKey}`;
        const slotEntry = this.mem.slots.get(sKey);
        if (slotEntry) {
          slotEntry.booked = Math.max(0, slotEntry.booked - updated.count);
        }
        if (updated.batchCode) {
          const b = this.mem.batches.get(updated.batchCode);
          if (b) b.orderCount = Math.max(0, b.orderCount - 1);
        }
      }

      this._appendMemEvent(updated, from, to, role, role, actorLat, actorLng, note, actorIp);
      this._enqueueMemOutbox(
        to === 1 ? 'PARTNER_ASSIGNED' : to === 5 ? 'DELIVERY_COMPLETED' : to === 6 ? 'BOOKING_CANCELLED' : 'STATUS_CHANGED',
        updated.orderCode,
        { from, to, status: STAGES[to], sealCode }
      );
    }

    const events = await this.getEvents(updated.orderCode);
    const batch = await this.getBatch(updated.batchCode);
    const serialized = this.serializeBooking(updated, role, events, batch);
    eventHub.publish(updated.orderCode, 'status_change', {
      statusIndex: updated.statusIndex,
      status: STAGES[updated.statusIndex],
      lat: actorLat,
      lng: actorLng,
      sealCode: updated.sealCode,
      thermalSla: serialized.thermalSla,
    });
    return serialized;
  }

  async updatePartnerLocation(record, role, lat, lng) {
    if (role !== 'partner') {
      throw new HttpError(403, 'Only the assigned partner can publish GPS updates.', 'FORBIDDEN');
    }
    if (this.pool) {
      await this.pool.query(
        'UPDATE bookings SET partner_lat = $1, partner_lng = $2, updated_at = now() WHERE id = $3',
        [lat, lng, record.id]
      );
    } else {
      record.partnerLat = lat;
      record.partnerLng = lng;
      record.updatedAt = nowIso();
    }
    eventHub.publish(record.orderCode, 'rider_location', { lat, lng });
    return { lat, lng, updatedAt: nowIso() };
  }

  async confirmSeal(record, role, intact, actorIp) {
    if (role !== 'recipient') {
      throw new HttpError(403, 'Only the recipient can confirm the tamper-evident seal.', 'FORBIDDEN');
    }
    if (!record.sealCode) {
      throw new HttpError(400, 'No seal code has been recorded yet.', 'SEAL_MISSING');
    }
    if (this.pool) {
      await this.pool.query(
        'UPDATE bookings SET seal_confirmed_by_recipient = $1, updated_at = now() WHERE id = $2',
        [intact, record.id]
      );
    } else {
      record.sealConfirmedByRecipient = intact;
      record.updatedAt = nowIso();
    }
    await this.logSecurityAudit(
      record.orderCode,
      intact ? 'SEAL_CONFIRMED' : 'SEAL_TAMPER_REPORTED',
      intact ? 'info' : 'critical',
      role,
      actorIp,
      { sealCode: record.sealCode, intact }
    );
    eventHub.publish(record.orderCode, 'seal_update', { intact, sealCode: record.sealCode });
    return { sealCode: record.sealCode, intact };
  }

  async triggerSos(record, role, message, actorIp) {
    if (role !== 'sender' && role !== 'recipient') {
      throw new HttpError(403, 'Only sender or recipient can trigger trip SOS.', 'FORBIDDEN');
    }
    const ts = nowIso();
    if (this.pool) {
      await this.pool.query(
        'UPDATE bookings SET sos_active = true, sos_triggered_at = $1, updated_at = now() WHERE id = $2',
        [ts, record.id]
      );
      await this.pool.query(
        `INSERT INTO outbox_events (event_type, aggregate_id, payload)
         VALUES ('SOS_ALERT', $1, $2::jsonb)`,
        [record.orderCode, JSON.stringify({ role, message: sanitizeText(message, 200) })]
      );
    } else {
      record.sosActive = true;
      record.sosTriggeredAt = ts;
      record.updatedAt = ts;
      this._enqueueMemOutbox('SOS_ALERT', record.orderCode, { role, message: sanitizeText(message, 200) });
    }
    await this.logSecurityAudit(record.orderCode, 'SOS_TRIGGERED', 'critical', role, actorIp, {
      message: sanitizeText(message, 200),
    });
    eventHub.publish(record.orderCode, 'sos_alert', { active: true, triggeredAt: ts, role });
    return { sosActive: true, triggeredAt: ts };
  }

  async processOutboxBatch() {
    if (this.pool) {
      const q = await this.pool.query(
        `WITH next_jobs AS (
          SELECT id FROM outbox_events
          WHERE status = 'pending'
          ORDER BY created_at ASC, id ASC
          LIMIT 10
          FOR UPDATE SKIP LOCKED
        )
        UPDATE outbox_events o
        SET status = 'processed', attempts = o.attempts + 1, processed_at = now()
        FROM next_jobs
        WHERE o.id = next_jobs.id
        RETURNING o.id, o.event_type, o.aggregate_id`
      );
      return q.rowCount || 0;
    }

    let count = 0;
    for (const job of this.mem.outbox) {
      if (job.status === 'pending' && count < 10) {
        job.status = 'processed';
        job.attempts += 1;
        job.processedAt = nowIso();
        count += 1;
      }
    }
    return count;
  }

  async getOpsOverview(routingHealth) {
    if (this.pool) {
      const [statusQ, batchQ, outboxQ, auditQ, eventQ, slotQ, partnerQ] = await Promise.all([
        this.pool.query('SELECT status_index, COUNT(*)::int AS cnt FROM bookings GROUP BY status_index'),
        this.pool.query('SELECT batch_code, delivery_date, delivery_slot, pickup_cell, drop_cell, order_count, max_orders, status FROM route_batches ORDER BY created_at DESC LIMIT 12'),
        this.pool.query('SELECT status, COUNT(*)::int AS cnt FROM outbox_events GROUP BY status'),
        this.pool.query('SELECT id, order_code, event_type, severity, actor_role, created_at FROM security_audit_logs ORDER BY created_at DESC LIMIT 15'),
        this.pool.query('SELECT id, order_code, from_status, to_status, actor_role, created_at FROM delivery_events ORDER BY created_at DESC LIMIT 12'),
        this.pool.query('SELECT SUM(booked_count)::int AS booked, SUM(max_capacity)::int AS max_cap FROM slot_capacity'),
        this.pool.query('SELECT code, name, rating, vehicle, is_available FROM partners ORDER BY code ASC'),
      ]);

      const stageCounts = STAGES.map((label, idx) => ({
        stage: idx,
        label,
        count: statusQ.rows.find((r) => Number(r.status_index) === idx)?.cnt || 0,
      }));
      const totalOrders = stageCounts.reduce((sum, s) => sum + s.count, 0);
      const pendingJobs = outboxQ.rows.find((r) => r.status === 'pending')?.cnt || 0;
      const processedJobs = outboxQ.rows.find((r) => r.status === 'processed')?.cnt || 0;

      return {
        mode: this.mode,
        timestamp: nowIso(),
        totals: {
          totalOrders,
          activeOrders: stageCounts.filter((s) => s.stage <= 4).reduce((sum, s) => sum + s.count, 0),
          deliveredOrders: stageCounts[5].count,
          cancelledOrders: stageCounts[6].count,
          batches: batchQ.rowCount,
          slotBooked: slotQ.rows[0]?.booked || 0,
          slotCapacity: slotQ.rows[0]?.max_cap || SLOT_MAX_CAPACITY,
        },
        stageCounts,
        batches: batchQ.rows.map((b) => ({
          batchCode: b.batch_code,
          date: b.delivery_date instanceof Date ? b.delivery_date.toISOString().slice(0, 10) : String(b.delivery_date).slice(0, 10),
          slot: b.delivery_slot,
          pickupCell: b.pickup_cell,
          dropCell: b.drop_cell,
          orderCount: Number(b.order_count),
          maxOrders: Number(b.max_orders),
          status: b.status,
        })),
        partners: partnerQ.rows.map((p) => ({
          code: p.code,
          name: p.name,
          rating: Number(p.rating),
          vehicle: p.vehicle,
          available: Boolean(p.is_available),
        })),
        outbox: { pending: pendingJobs, processed: processedJobs },
        realtime: eventHub.getStats(),
        routing: routingHealth,
        recentAudit: auditQ.rows.map((a) => ({
          id: Number(a.id),
          orderCode: a.order_code,
          eventType: a.event_type,
          severity: a.severity,
          actorRole: a.actor_role,
          createdAt: new Date(a.created_at).toISOString(),
        })),
        recentEvents: eventQ.rows.map((e) => ({
          id: Number(e.id),
          orderCode: e.order_code,
          fromStatus: e.from_status,
          toStatus: Number(e.to_status),
          stageLabel: STAGES[Number(e.to_status)],
          actorRole: e.actor_role,
          createdAt: new Date(e.created_at).toISOString(),
        })),
      };
    }

    const counts = Array(STAGES.length).fill(0);
    for (const b of this.mem.bookings.values()) {
      counts[b.statusIndex] = (counts[b.statusIndex] || 0) + 1;
    }
    const stageCounts = STAGES.map((label, stage) => ({ stage, label, count: counts[stage] }));
    const totalOrders = this.mem.bookings.size;
    let slotBooked = 0;
    let slotCapacity = 0;
    for (const s of this.mem.slots.values()) {
      slotBooked += s.booked;
      slotCapacity += s.max;
    }
    const pendingJobs = this.mem.outbox.filter((j) => j.status === 'pending').length;
    const processedJobs = this.mem.outbox.filter((j) => j.status === 'processed').length;

    return {
      mode: this.mode,
      timestamp: nowIso(),
      totals: {
        totalOrders,
        activeOrders: counts.slice(0, 5).reduce((a, b) => a + b, 0),
        deliveredOrders: counts[5],
        cancelledOrders: counts[6],
        batches: this.mem.batches.size,
        slotBooked,
        slotCapacity: slotCapacity || SLOT_MAX_CAPACITY,
      },
      stageCounts,
      batches: [...this.mem.batches.values()].slice(-12).reverse().map((b) => ({
        batchCode: b.batchCode,
        date: b.deliveryDate,
        slot: b.deliverySlot,
        pickupCell: b.pickupCell,
        dropCell: b.dropCell,
        orderCount: b.orderCount,
        maxOrders: b.maxOrders,
        status: b.status,
      })),
      partners: [...this.mem.partners.values()].map((p) => ({
        code: p.code,
        name: p.name,
        rating: p.rating,
        vehicle: p.vehicle,
        available: p.isAvailable,
      })),
      outbox: { pending: pendingJobs, processed: processedJobs },
      realtime: eventHub.getStats(),
      routing: routingHealth,
      recentAudit: this.mem.audit.slice(0, 15).map((a) => ({
        id: a.id,
        orderCode: a.orderCode,
        eventType: a.eventType,
        severity: a.severity,
        actorRole: a.actorRole,
        createdAt: a.createdAt,
      })),
      recentEvents: this.mem.events.slice(-12).reverse().map((e) => ({
        id: e.id,
        orderCode: e.orderCode,
        fromStatus: e.fromStatus,
        toStatus: e.toStatus,
        stageLabel: STAGES[e.toStatus],
        actorRole: e.actorRole,
        createdAt: e.createdAt,
      })),
    };
  }

  // ------------------------------------------------------------------
  // Subscription Engine (Weekly / Monthly + Skip-a-Day + Return Dabba)
  // ------------------------------------------------------------------

  _serializeSub(s) {
    return {
      subCode: s.subCode,
      planName: s.planName,
      pickupAddress: s.pickupAddress,
      pickupDetails: s.pickupDetails || '',
      pickupName: s.pickupName,
      pickupPhoneMasked: maskPhone(s.pickupPhone),
      pickupLat: s.pickupLat,
      pickupLng: s.pickupLng,
      destinationName: s.destinationName,
      dropAddress: s.dropAddress,
      recipientName: s.recipientName,
      recipientPhoneMasked: maskPhone(s.recipientPhone),
      dropLat: s.dropLat,
      dropLng: s.dropLng,
      slot: s.slot,
      count: s.count,
      returnTiffin: Boolean(s.returnTiffin),
      returnSlot: s.returnSlot || '',
      startDate: s.startDate,
      totalDays: s.totalDays,
      remainingCredits: s.remainingCredits,
      skippedDates: Array.isArray(s.skippedDates) ? s.skippedDates : [],
      walletBalanceRupees: s.walletBalanceRupees || 0,
      status: s.status,
      price: s.price,
      paymentStatus: s.paymentStatus,
      razorpayOrderId: s.razorpayOrderId || null,
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
    };
  }

  _mapPgSub(r) {
    return {
      id: r.id,
      subCode: r.sub_code,
      planName: r.plan_name,
      pickupAddress: r.pickup_address,
      pickupDetails: r.pickup_details || '',
      pickupName: r.pickup_name,
      pickupPhone: r.pickup_phone,
      pickupLat: Number(r.pickup_lat),
      pickupLng: Number(r.pickup_lng),
      dropAddress: r.drop_address,
      destinationName: r.destination_name,
      recipientName: r.recipient_name,
      recipientPhone: r.recipient_phone,
      dropLat: Number(r.drop_lat),
      dropLng: Number(r.drop_lng),
      slot: r.delivery_slot,
      count: Number(r.tiffin_count),
      returnTiffin: Boolean(r.return_tiffin),
      returnSlot: r.return_slot || '',
      startDate: r.start_date instanceof Date ? r.start_date.toISOString().slice(0, 10) : String(r.start_date).slice(0, 10),
      totalDays: Number(r.total_days),
      remainingCredits: Number(r.remaining_credits),
      skippedDates: Array.isArray(r.skipped_dates) ? r.skipped_dates : [],
      walletBalanceRupees: Number(r.wallet_balance_rupees || 0),
      status: r.status,
      price: Number(r.price_rupees),
      paymentStatus: r.payment_status || 'paid',
      razorpayOrderId: r.razorpay_order_id || null,
      razorpayPaymentId: r.razorpay_payment_id || null,
      tokenHash: r.token_hash,
      createdAt: r.created_at ? new Date(r.created_at).toISOString() : nowIso(),
      updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : nowIso(),
    };
  }

  async createSubscription(input, planMeta, actorIp) {
    const subCode = `SUB-${generateOrderCode().slice(4)}`;
    const token = generateCapabilityToken();
    const tokenHash = hashToken(token);
    const totalDays = planMeta.days;
    const totalPrice = planMeta.price + (input.returnTiffin ? totalDays * 12 : 0);

    const clean = {
      pickupAddress: sanitizeText(input.pickupAddress, 220),
      pickupDetails: sanitizeText(input.pickupDetails || '', 160),
      pickupName: sanitizeText(input.pickupName, 80),
      pickupPhone: input.pickupPhone,
      dropAddress: sanitizeText(input.dropAddress, 220),
      destinationName: sanitizeText(input.destinationName, 120),
      recipientName: sanitizeText(input.recipientName, 80),
      recipientPhone: input.recipientPhone,
    };

    if (this.pool) {
      const ins = await this.pool.query(
        `INSERT INTO subscriptions (
          sub_code, plan_name, pickup_address, pickup_details, pickup_name, pickup_phone,
          pickup_lat, pickup_lng, drop_address, destination_name, recipient_name, recipient_phone,
          drop_lat, drop_lng, delivery_slot, tiffin_count, return_tiffin, return_slot,
          start_date, total_days, remaining_credits, skipped_dates, wallet_balance_rupees,
          status, price_rupees, payment_status, razorpay_order_id, razorpay_payment_id, token_hash
        ) VALUES (
          $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,'[]'::jsonb,0,
          'active',$22,$23,$24,$25,$26
        ) RETURNING *`,
        [
          subCode, planMeta.name, clean.pickupAddress, clean.pickupDetails, clean.pickupName, clean.pickupPhone,
          input.pickupLat, input.pickupLng, clean.dropAddress, clean.destinationName, clean.recipientName, clean.recipientPhone,
          input.dropLat, input.dropLng, input.slot, input.count, Boolean(input.returnTiffin), input.returnTiffin ? input.returnSlot : '',
          input.startDate, totalDays, totalDays, totalPrice,
          input.razorpayPaymentId ? 'paid_razorpay_test' : 'active_demo',
          input.razorpayOrderId || null, input.razorpayPaymentId || null, tokenHash,
        ]
      );
      await this.logSecurityAudit(subCode, 'SUBSCRIPTION_CREATED', 'info', 'sender', actorIp, { plan: planMeta.name });
      return { subscription: this._serializeSub(this._mapPgSub(ins.rows[0])), token };
    }

    const record = {
      id: randomUUID(),
      subCode,
      planName: planMeta.name,
      ...clean,
      pickupLat: input.pickupLat,
      pickupLng: input.pickupLng,
      dropLat: input.dropLat,
      dropLng: input.dropLng,
      slot: input.slot,
      count: input.count,
      returnTiffin: Boolean(input.returnTiffin),
      returnSlot: input.returnTiffin ? input.returnSlot : '',
      startDate: input.startDate,
      totalDays,
      remainingCredits: totalDays,
      skippedDates: [],
      walletBalanceRupees: 0,
      status: 'active',
      price: totalPrice,
      paymentStatus: input.razorpayPaymentId ? 'paid_razorpay_test' : 'active_demo',
      razorpayOrderId: input.razorpayOrderId || null,
      razorpayPaymentId: input.razorpayPaymentId || null,
      tokenHash,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    this.mem.subscriptions.set(record.id, record);
    this._appendMemAudit(subCode, 'SUBSCRIPTION_CREATED', 'info', 'sender', actorIp, { plan: planMeta.name });
    return { subscription: this._serializeSub(record), token };
  }

  async resolveSubscriptionByToken(rawToken) {
    if (!rawToken || rawToken.length < 16) return null;
    const tokenHash = hashToken(rawToken);
    if (this.pool) {
      const q = await this.pool.query('SELECT * FROM subscriptions WHERE token_hash = $1 LIMIT 1', [tokenHash]);
      return q.rowCount ? this._mapPgSub(q.rows[0]) : null;
    }
    for (const s of this.mem.subscriptions.values()) {
      if (s.tokenHash === tokenHash) return s;
    }
    return null;
  }

  async skipSubscriptionDay(sub, date) {
    const skipped = new Set(sub.skippedDates || []);
    let added = false;
    if (skipped.has(date)) {
      skipped.delete(date);
    } else {
      skipped.add(date);
      added = true;
    }
    const nextSkipped = [...skipped].sort();
    const walletDelta = added ? 0 : 0; // Skipping preserves meal credit & extends end date

    if (this.pool) {
      const q = await this.pool.query(
        `UPDATE subscriptions
         SET skipped_dates = $1::jsonb, wallet_balance_rupees = wallet_balance_rupees + $2, updated_at = now()
         WHERE id = $3 RETURNING *`,
        [JSON.stringify(nextSkipped), walletDelta, sub.id]
      );
      return { subscription: this._serializeSub(this._mapPgSub(q.rows[0])), skipped: added };
    }
    sub.skippedDates = nextSkipped;
    sub.walletBalanceRupees = (sub.walletBalanceRupees || 0) + walletDelta;
    sub.updatedAt = nowIso();
    return { subscription: this._serializeSub(sub), skipped: added };
  }

  async toggleSubscriptionPause(sub) {
    const nextStatus = sub.status === 'paused' ? 'active' : 'paused';
    if (this.pool) {
      const q = await this.pool.query(
        'UPDATE subscriptions SET status = $1, updated_at = now() WHERE id = $2 RETURNING *',
        [nextStatus, sub.id]
      );
      return this._serializeSub(this._mapPgSub(q.rows[0]));
    }
    sub.status = nextStatus;
    sub.updatedAt = nowIso();
    return this._serializeSub(sub);
  }

  async consumeSubscriptionCredit(sub) {
    if (sub.status !== 'active') {
      throw new HttpError(409, 'Subscription is currently paused. Resume it to dispatch a tiffin.', 'SUB_PAUSED');
    }
    if (sub.remainingCredits <= 0) {
      throw new HttpError(409, 'No meal credits remaining on this subscription.', 'NO_CREDITS');
    }
    if (this.pool) {
      const q = await this.pool.query(
        `UPDATE subscriptions
         SET remaining_credits = remaining_credits - 1, updated_at = now()
         WHERE id = $1 AND remaining_credits > 0 RETURNING *`,
        [sub.id]
      );
      if (!q.rowCount) throw new HttpError(409, 'No meal credits remaining.', 'NO_CREDITS');
      return this._serializeSub(this._mapPgSub(q.rows[0]));
    }
    sub.remainingCredits -= 1;
    sub.updatedAt = nowIso();
    return this._serializeSub(sub);
  }
}
