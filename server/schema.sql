CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE TABLE IF NOT EXISTS bookings (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), order_code TEXT UNIQUE NOT NULL,
 pickup_address TEXT NOT NULL, pickup_details TEXT DEFAULT '', pickup_name TEXT NOT NULL, pickup_phone TEXT NOT NULL,
 drop_address TEXT NOT NULL, destination_name TEXT NOT NULL, recipient_name TEXT NOT NULL, recipient_phone TEXT NOT NULL,
 delivery_date DATE NOT NULL, delivery_slot TEXT NOT NULL, tiffin_count INTEGER NOT NULL CHECK (tiffin_count > 0),
 instructions TEXT DEFAULT '', distance_km NUMERIC(5,1) NOT NULL, price_rupees INTEGER NOT NULL,
 status_index INTEGER NOT NULL DEFAULT 0 CHECK(status_index BETWEEN 0 AND 5), created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

