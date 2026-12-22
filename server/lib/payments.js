import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const SANDBOX_SECRET = process.env.RAZORPAY_KEY_SECRET || 'rzp_test_swiggy_tiffin_sandbox_secret';
const KEY_ID = process.env.RAZORPAY_KEY_ID || 'rzp_test_SwiggyTiffin01';

// In-memory order registry to bind orderId -> expected server-verified amount
const testOrders = new Map();

export async function createRazorpayOrder({ amountRupees, receipt, notes = {} }) {
  const amountPaise = Math.max(100, Math.round(Number(amountRupees) * 100));

  // If real Razorpay test credentials are configured in .env, call Razorpay Orders API
  if (process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET) {
    const auth = Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString('base64');
    const res = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency: 'INR',
        receipt: receipt.slice(0, 40),
        notes,
      }),
    });
    if (res.ok) {
      const order = await res.json();
      testOrders.set(order.id, { amountPaise, receipt, createdAt: Date.now() });
      return {
        mode: 'razorpay_live_test',
        keyId: process.env.RAZORPAY_KEY_ID,
        orderId: order.id,
        amountPaise,
        amountRupees: amountPaise / 100,
        currency: 'INR',
      };
    }
  }

  // Zero-key Sandbox Mode with real HMAC-SHA256 verification
  const orderId = `order_test_${randomBytes(6).toString('hex')}`;
  testOrders.set(orderId, { amountPaise, receipt, createdAt: Date.now() });
  return {
    mode: 'razorpay_sandbox',
    keyId: KEY_ID,
    orderId,
    amountPaise,
    amountRupees: amountPaise / 100,
    currency: 'INR',
  };
}

export function generateTestPaymentSignature(orderId, paymentId) {
  return createHmac('sha256', SANDBOX_SECRET)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
}

export function verifyRazorpaySignature({ orderId, paymentId, signature }) {
  if (!orderId || !paymentId || !signature) {
    return { valid: false, reason: 'Missing Razorpay verification fields.' };
  }
  const expected = generateTestPaymentSignature(orderId, paymentId);
  const a = Buffer.from(String(signature), 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { valid: false, reason: 'Invalid Razorpay HMAC-SHA256 signature.' };
  }
  const orderMeta = testOrders.get(orderId) || null;
  return { valid: true, orderMeta };
}

export function issueSandboxPayment(orderId) {
  const paymentId = `pay_test_${randomBytes(6).toString('hex')}`;
  const signature = generateTestPaymentSignature(orderId, paymentId);
  return { orderId, paymentId, signature };
}
