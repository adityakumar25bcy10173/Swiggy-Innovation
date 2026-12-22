import { useState } from 'react';
import { Check, CreditCard, Lock, ShieldCheck, Smartphone, X } from 'lucide-react';
import { executeRazorpaySandboxPay, verifyRazorpayPayment } from '../api';
import type { RazorpayOrderDTO } from '../types';

interface Props {
  order: RazorpayOrderDTO;
  title: string;
  subtitle: string;
  onSuccess: (payment: { orderId: string; paymentId: string; signature: string }) => void;
  onCancel: () => void;
}

export function RazorpayCheckoutModal({
  order,
  title,
  subtitle,
  onSuccess,
  onCancel,
}: Props) {
  const [method, setMethod] = useState<'upi' | 'card' | 'netbanking'>('upi');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function handlePay() {
    setErr('');
    setBusy(true);
    try {
      const payment = await executeRazorpaySandboxPay(order.orderId);
      const check = await verifyRazorpayPayment(payment);
      if (!check.verified) {
        throw new Error('Payment signature verification failed.');
      }
      onSuccess(payment);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Payment failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="overlay" onClick={onCancel}>
      <div className="modal rzp-modal" onClick={(e) => e.stopPropagation()}>
        <button className="close" aria-label="Close checkout" onClick={onCancel}>
          <X />
        </button>

        <div className="rzp-head">
          <div className="rzp-brand">
            <span className="rzp-logo">R</span>
            <div>
              <b>Swiggy Tiffin</b>
              <small>{order.mode === 'razorpay_live_test' ? 'Razorpay Test' : 'Razorpay Test Sandbox'}</small>
            </div>
          </div>
          <div className="rzp-amount">
            <small>PAYABLE</small>
            <b>₹{order.amountRupees}</b>
          </div>
        </div>

        <div className="rzp-summary">
          <b>{title}</b>
          <small>{subtitle}</small>
          <code>Order ID: {order.orderId}</code>
        </div>

        <div className="rzp-methods">
          <button
            type="button"
            className={method === 'upi' ? 'active' : ''}
            onClick={() => setMethod('upi')}
          >
            <Smartphone size={15} />
            <span>UPI / GPay / PhonePe</span>
            {method === 'upi' && <Check size={14} />}
          </button>
          <button
            type="button"
            className={method === 'card' ? 'active' : ''}
            onClick={() => setMethod('card')}
          >
            <CreditCard size={15} />
            <span>Card (Test Visa 4111)</span>
            {method === 'card' && <Check size={14} />}
          </button>
          <button
            type="button"
            className={method === 'netbanking' ? 'active' : ''}
            onClick={() => setMethod('netbanking')}
          >
            <ShieldCheck size={15} />
            <span>Netbanking (HDFC / SBI Test)</span>
            {method === 'netbanking' && <Check size={14} />}
          </button>
        </div>

        {err && <div className="error">{err}</div>}

        <button type="button" className="primary submit" disabled={busy} onClick={handlePay}>
          <Lock size={15} />
          {busy ? 'Verifying HMAC-SHA256…' : `Pay ₹${order.amountRupees} (Test Mode)`}
        </button>

        <p className="rzp-note">
          Real HMAC-SHA256 signature verification on backend. No real money is charged.
        </p>
      </div>
    </div>
  );
}
