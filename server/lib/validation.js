import { z } from 'zod';
import { RETURN_SLOTS, SLOTS, SUBSCRIPTION_PLANS } from './constants.js';

const indianPhoneSchema = z
  .string()
  .trim()
  .transform((val) => val.replace(/\D/g, ''))
  .refine((val) => /^[6-9]\d{9}$/.test(val), {
    message: 'Enter a valid 10-digit Indian mobile number starting with 6–9.',
  });

const dateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Delivery date must be in YYYY-MM-DD format.')
  .refine((val) => {
    const parsed = new Date(`${val}T00:00:00Z`);
    if (Number.isNaN(parsed.getTime())) return false;
    const yesterdayUtc = new Date();
    yesterdayUtc.setUTCHours(0, 0, 0, 0);
    yesterdayUtc.setUTCDate(yesterdayUtc.getUTCDate() - 1);
    return parsed >= yesterdayUtc;
  }, 'Delivery date cannot be in the past.');

const coordLat = z.coerce.number().min(8).max(37);
const coordLng = z.coerce.number().min(68).max(97);

export const geocodeQuerySchema = z.object({
  q: z.string().trim().min(2).max(100),
  lat: z.coerce.number().min(8).max(37).optional(),
  lng: z.coerce.number().min(68).max(97).optional(),
});

export const routeRequestSchema = z.object({
  pickupLat: coordLat,
  pickupLng: coordLng,
  dropLat: coordLat,
  dropLng: coordLng,
  count: z.coerce.number().int().min(1).max(5).default(1),
  slot: z.enum(SLOTS).default(SLOTS[2]),
  returnTiffin: z.boolean().optional().default(false),
});

export const slotQuerySchema = z.object({
  date: dateSchema,
  lat: z.coerce.number().min(8).max(37).default(12.9716),
  lng: z.coerce.number().min(68).max(97).default(77.5946),
});

export const createBookingSchema = z
  .object({
    pickupAddress: z.string().trim().min(4, 'Enter a full home pickup address.').max(220),
    pickupDetails: z.string().trim().max(160).optional().default(''),
    pickupName: z.string().trim().min(2, 'Enter sender name.').max(80),
    pickupPhone: indianPhoneSchema,
    pickupLat: coordLat.default(12.9719),
    pickupLng: coordLng.default(77.6412),
    dropAddress: z.string().trim().min(4, 'Enter a full destination address.').max(220),
    destinationName: z.string().trim().min(2, 'Enter college, office or hostel name.').max(120),
    recipientName: z.string().trim().min(2, 'Enter recipient name.').max(80),
    recipientPhone: indianPhoneSchema,
    dropLat: coordLat.default(12.9345),
    dropLng: coordLng.default(77.6061),
    date: dateSchema,
    slot: z.enum(SLOTS),
    count: z.coerce.number().int().min(1).max(5).default(1),
    returnTiffin: z.boolean().optional().default(false),
    returnSlot: z.enum(RETURN_SLOTS).optional().default(RETURN_SLOTS[0]),
    instructions: z.string().trim().max(240).optional().default(''),
    razorpayOrderId: z.string().trim().max(80).optional(),
    razorpayPaymentId: z.string().trim().max(80).optional(),
    razorpaySignature: z.string().trim().max(160).optional(),
  })
  .refine(
    (data) =>
      data.pickupAddress.trim().toLowerCase() !== data.dropAddress.trim().toLowerCase(),
    {
      message: 'Pickup and destination addresses must be different.',
      path: ['dropAddress'],
    }
  );

export const advanceStatusSchema = z.object({
  statusIndex: z.coerce.number().int().min(0).max(6),
  lat: z.coerce.number().min(8).max(37).optional(),
  lng: z.coerce.number().min(68).max(97).optional(),
  otp: z.string().trim().regex(/^\d{6}$/, 'OTP must be 6 digits.').optional(),
  sealCode: z
    .string()
    .trim()
    .min(3)
    .max(24)
    .regex(/^[A-Za-z0-9-]+$/, 'Seal code can only contain letters, numbers, and hyphens.')
    .optional(),
  note: z.string().trim().max(160).optional(),
  reason: z.string().trim().max(160).optional(),
});

export const verifyOtpSchema = z.object({
  kind: z.enum(['pickup', 'drop']),
  otp: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit OTP.'),
});

export const locationUpdateSchema = z.object({
  lat: coordLat,
  lng: coordLng,
});

export const sealConfirmSchema = z.object({
  intact: z.boolean(),
});

export const sosSchema = z.object({
  message: z.string().trim().max(200).optional().default('Emergency assistance requested.'),
});

export const razorpayOrderSchema = z.object({
  pickupLat: coordLat,
  pickupLng: coordLng,
  dropLat: coordLat,
  dropLng: coordLng,
  count: z.coerce.number().int().min(1).max(5).default(1),
  slot: z.enum(SLOTS).default(SLOTS[2]),
  returnTiffin: z.boolean().optional().default(false),
  planName: z.enum(Object.keys(SUBSCRIPTION_PLANS)).optional(),
});

export const razorpayVerifySchema = z.object({
  orderId: z.string().trim().min(6).max(80),
  paymentId: z.string().trim().min(6).max(80),
  signature: z.string().trim().min(16).max(160),
});

export const createSubscriptionSchema = z.object({
  planName: z.enum(Object.keys(SUBSCRIPTION_PLANS)),
  pickupAddress: z.string().trim().min(4).max(220),
  pickupDetails: z.string().trim().max(160).optional().default(''),
  pickupName: z.string().trim().min(2).max(80),
  pickupPhone: indianPhoneSchema,
  pickupLat: coordLat.default(12.9719),
  pickupLng: coordLng.default(77.6412),
  dropAddress: z.string().trim().min(4).max(220),
  destinationName: z.string().trim().min(2).max(120),
  recipientName: z.string().trim().min(2).max(80),
  recipientPhone: indianPhoneSchema,
  dropLat: coordLat.default(12.9345),
  dropLng: coordLng.default(77.6061),
  startDate: dateSchema,
  slot: z.enum(SLOTS),
  count: z.coerce.number().int().min(1).max(5).default(1),
  returnTiffin: z.boolean().optional().default(false),
  returnSlot: z.enum(RETURN_SLOTS).optional().default(RETURN_SLOTS[0]),
  razorpayOrderId: z.string().trim().max(80).optional(),
  razorpayPaymentId: z.string().trim().max(80).optional(),
  razorpaySignature: z.string().trim().max(160).optional(),
});

export const skipDaySchema = z.object({
  date: dateSchema,
});
