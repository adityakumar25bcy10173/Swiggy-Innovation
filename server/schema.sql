CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS partners (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  rating NUMERIC(3,2) NOT NULL DEFAULT 4.80,
  vehicle TEXT NOT NULL DEFAULT 'EV Scooter',
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  is_available BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS route_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_code TEXT UNIQUE NOT NULL,
  delivery_date DATE NOT NULL,
  delivery_slot TEXT NOT NULL,
  corridor_key TEXT NOT NULL,
  pickup_cell TEXT NOT NULL,
  drop_cell TEXT NOT NULL,
  partner_id UUID REFERENCES partners(id),
  order_count INTEGER NOT NULL DEFAULT 0,
  max_orders INTEGER NOT NULL DEFAULT 5,
  status TEXT NOT NULL DEFAULT 'forming',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_code TEXT UNIQUE NOT NULL,
  pickup_address TEXT NOT NULL,
  pickup_details TEXT DEFAULT '',
  pickup_name TEXT NOT NULL,
  pickup_phone TEXT NOT NULL,
  drop_address TEXT NOT NULL,
  destination_name TEXT NOT NULL,
  recipient_name TEXT NOT NULL,
  recipient_phone TEXT NOT NULL,
  delivery_date DATE NOT NULL,
  delivery_slot TEXT NOT NULL,
  tiffin_count INTEGER NOT NULL CHECK (tiffin_count > 0),
  instructions TEXT DEFAULT '',
  distance_km NUMERIC(5,1) NOT NULL,
  price_rupees INTEGER NOT NULL,
  status_index INTEGER NOT NULL DEFAULT 0 CHECK (status_index BETWEEN 0 AND 6),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Upgrade existing v1 tables safely without dropping data
ALTER TABLE bookings DROP CONSTRAINT IF EXISTS bookings_status_index_check;
ALTER TABLE bookings ADD CONSTRAINT bookings_status_index_check CHECK (status_index BETWEEN 0 AND 6);

ALTER TABLE bookings ADD COLUMN IF NOT EXISTS pickup_lat DOUBLE PRECISION NOT NULL DEFAULT 12.9784;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS pickup_lng DOUBLE PRECISION NOT NULL DEFAULT 77.6408;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS drop_lat DOUBLE PRECISION NOT NULL DEFAULT 12.9345;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS drop_lng DOUBLE PRECISION NOT NULL DEFAULT 77.6061;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS duration_min INTEGER NOT NULL DEFAULT 22;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS route_source TEXT NOT NULL DEFAULT 'fallback';
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS route_polyline JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS pickup_geohash TEXT NOT NULL DEFAULT 'tdr1y';
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS drop_geohash TEXT NOT NULL DEFAULT 'tdr1v';
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS batch_code TEXT;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS partner_id UUID REFERENCES partners(id);
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS partner_name TEXT;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS partner_rating NUMERIC(3,2);
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS partner_vehicle TEXT;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS partner_lat DOUBLE PRECISION;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS partner_lng DOUBLE PRECISION;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS sender_token_hash TEXT;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS recipient_token_hash TEXT;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS partner_token_hash TEXT;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS pickup_otp_hash TEXT;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS pickup_otp_salt TEXT;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS pickup_otp_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS pickup_otp_verified BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS pickup_otp_locked_until TIMESTAMPTZ;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS pickup_otp_expires_at TIMESTAMPTZ;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS drop_otp_hash TEXT;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS drop_otp_salt TEXT;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS drop_otp_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS drop_otp_verified BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS drop_otp_locked_until TIMESTAMPTZ;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS drop_otp_expires_at TIMESTAMPTZ;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS seal_code TEXT;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS seal_confirmed_by_recipient BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS collected_at TIMESTAMPTZ;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS sla_deadline_at TIMESTAMPTZ;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMPTZ;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS cancellation_reason TEXT;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS sos_active BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS sos_triggered_at TIMESTAMPTZ;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS base_fee_rupees INTEGER NOT NULL DEFAULT 35;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS distance_fee_rupees INTEGER NOT NULL DEFAULT 0;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS extra_tiffin_fee_rupees INTEGER NOT NULL DEFAULT 0;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS surge_fee_rupees INTEGER NOT NULL DEFAULT 0;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS batch_discount_rupees INTEGER NOT NULL DEFAULT 0;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS return_tiffin BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS return_slot TEXT DEFAULT '';
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS return_fee_rupees INTEGER NOT NULL DEFAULT 0;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS subscription_code TEXT;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'pay_on_delivery';
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS razorpay_order_id TEXT;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS razorpay_payment_id TEXT;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE TABLE IF NOT EXISTS subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sub_code TEXT UNIQUE NOT NULL,
  plan_name TEXT NOT NULL,
  pickup_address TEXT NOT NULL,
  pickup_details TEXT DEFAULT '',
  pickup_name TEXT NOT NULL,
  pickup_phone TEXT NOT NULL,
  pickup_lat DOUBLE PRECISION NOT NULL,
  pickup_lng DOUBLE PRECISION NOT NULL,
  drop_address TEXT NOT NULL,
  destination_name TEXT NOT NULL,
  recipient_name TEXT NOT NULL,
  recipient_phone TEXT NOT NULL,
  drop_lat DOUBLE PRECISION NOT NULL,
  drop_lng DOUBLE PRECISION NOT NULL,
  delivery_slot TEXT NOT NULL,
  tiffin_count INTEGER NOT NULL DEFAULT 1,
  return_tiffin BOOLEAN NOT NULL DEFAULT false,
  return_slot TEXT DEFAULT '',
  start_date DATE NOT NULL,
  total_days INTEGER NOT NULL,
  remaining_credits INTEGER NOT NULL,
  skipped_dates JSONB NOT NULL DEFAULT '[]'::jsonb,
  wallet_balance_rupees INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  price_rupees INTEGER NOT NULL,
  payment_status TEXT NOT NULL DEFAULT 'paid',
  razorpay_order_id TEXT,
  razorpay_payment_id TEXT,
  token_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS delivery_events (
  id BIGSERIAL PRIMARY KEY,
  booking_id UUID REFERENCES bookings(id) ON DELETE CASCADE,
  order_code TEXT NOT NULL,
  from_status INTEGER,
  to_status INTEGER NOT NULL,
  actor_role TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  note TEXT DEFAULT '',
  ip_address TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS slot_capacity (
  delivery_date DATE NOT NULL,
  delivery_slot TEXT NOT NULL,
  zone_key TEXT NOT NULL,
  booked_count INTEGER NOT NULL DEFAULT 0,
  max_capacity INTEGER NOT NULL DEFAULT 25,
  PRIMARY KEY (delivery_date, delivery_slot, zone_key)
);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  key TEXT PRIMARY KEY,
  request_hash TEXT NOT NULL,
  status_code INTEGER NOT NULL,
  response_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS outbox_events (
  id BIGSERIAL PRIMARY KEY,
  event_type TEXT NOT NULL,
  aggregate_id TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'pending',
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS security_audit_logs (
  id BIGSERIAL PRIMARY KEY,
  order_code TEXT,
  event_type TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info',
  actor_role TEXT NOT NULL DEFAULT 'system',
  ip_address TEXT DEFAULT '',
  detail JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bookings_sender_token ON bookings (sender_token_hash);
CREATE INDEX IF NOT EXISTS idx_bookings_recipient_token ON bookings (recipient_token_hash);
CREATE INDEX IF NOT EXISTS idx_bookings_partner_token ON bookings (partner_token_hash);
CREATE INDEX IF NOT EXISTS idx_bookings_batch_code ON bookings (batch_code);
CREATE INDEX IF NOT EXISTS idx_bookings_slot ON bookings (delivery_date, delivery_slot, pickup_geohash);
CREATE INDEX IF NOT EXISTS idx_delivery_events_order ON delivery_events (order_code, created_at);
CREATE INDEX IF NOT EXISTS idx_outbox_pending ON outbox_events (status, created_at);
CREATE INDEX IF NOT EXISTS idx_security_audit_created ON security_audit_logs (created_at DESC);
