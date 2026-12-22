import {
  createHash,
  randomBytes,
  randomInt,
  scryptSync,
  timingSafeEqual,
} from 'node:crypto';

export function generateCapabilityToken() {
  return randomBytes(24).toString('base64url');
}

export function hashToken(token) {
  return createHash('sha256').update(String(token || '')).digest('hex');
}

export function generateOtp(digits = 6) {
  const min = 10 ** (digits - 1);
  const max = 10 ** digits;
  return String(randomInt(min, max));
}

export function hashOtp(otp) {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(String(otp), salt, 32).toString('hex');
  return { salt, hash };
}

export function verifyOtpHash(otp, salt, expectedHash) {
  if (!otp || !salt || !expectedHash) return false;
  try {
    const derived = scryptSync(String(otp), salt, 32);
    const expected = Buffer.from(expectedHash, 'hex');
    if (derived.length !== expected.length) return false;
    return timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function hashRequestBody(body) {
  return createHash('sha256').update(JSON.stringify(body || {})).digest('hex');
}

export function maskPhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 4) return '+91 ••••••••••';
  return `+91 ••••••${digits.slice(-4)}`;
}

export function sanitizeText(value, maxLen = 200) {
  return String(value ?? '')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLen);
}

export function generateOrderCode() {
  return `TIF-${randomBytes(3).toString('hex').toUpperCase()}`;
}

export function safeCompareStrings(a, b) {
  const bufA = Buffer.from(String(a || ''));
  const bufB = Buffer.from(String(b || ''));
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}
