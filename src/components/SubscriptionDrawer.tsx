import { useMemo, useState } from 'react';
import {
  Calendar,
  CalendarOff,
  Check,
  Pause,
  Play,
  RefreshCw,
  Send,
  Wallet,
  X,
} from 'lucide-react';
import {
  dispatchSubscriptionOrder,
  skipSubscriptionDay,
  toggleSubscriptionPause,
} from '../api';
import type { BatchInfo, BookingDTO, BookingTokens, DemoOtps, SubscriptionDTO } from '../types';

interface Props {
  open: boolean;
  subscription: SubscriptionDTO | null;
  token: string;
  onClose: () => void;
  onUpdate: (sub: SubscriptionDTO) => void;
  onDispatched: (res: {
    booking: BookingDTO;
    tokens: Required<BookingTokens>;
    demoOtps: DemoOtps;
    batch: BatchInfo;
  }) => void;
  onNotify: (msg: string) => void;
  onStartNewPlan: (planName: 'Weekly Tiffin' | 'Monthly Tiffin') => void;
}

function getUpcomingDays(startDate: string, count = 7): string[] {
  const base = new Date(`${startDate}T00:00:00Z`);
  if (Number.isNaN(base.getTime())) return [];
  const days: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const d = new Date(base);
    d.setUTCDate(base.getUTCDate() + i);
    days.push(d.toISOString().slice(0, 10));
  }
  return days;
}

export function SubscriptionDrawer({
  open,
  subscription,
  token,
  onClose,
  onUpdate,
  onDispatched,
  onNotify,
  onStartNewPlan,
}: Props) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const scheduleDays = useMemo(
    () => (subscription ? getUpcomingDays(subscription.startDate, 7) : []),
    [subscription?.startDate]
  );

  if (!open) return null;

  async function handleSkip(date: string) {
    if (!token) return;
    setErr('');
    setBusy(true);
    try {
      const res = await skipSubscriptionDay(token, date);
      onUpdate(res.subscription);
      onNotify(res.skipped ? `Skipped ${date} — meal credit preserved!` : `Restored ${date}.`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not update schedule.');
    } finally {
      setBusy(false);
    }
  }

  async function handlePause() {
    if (!token) return;
    setErr('');
    setBusy(true);
    try {
      const res = await toggleSubscriptionPause(token);
      onUpdate(res.subscription);
      onNotify(
        res.subscription.status === 'paused'
          ? 'Subscription paused. No credits will be used.'
          : 'Subscription resumed!'
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not pause subscription.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDispatch() {
    if (!token || !subscription) return;
    setErr('');
    setBusy(true);
    try {
      const nextDate =
        scheduleDays.find((d) => !subscription.skippedDates.includes(d)) ||
        subscription.startDate;
      const res = await dispatchSubscriptionOrder(token, nextDate);
      onUpdate(res.subscription);
      onDispatched(res);
      onNotify(`Dispatched ${res.booking.orderCode} for ${nextDate}!`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not dispatch tiffin.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="ops-backdrop" onClick={onClose}>
      <aside className="ops-drawer" onClick={(e) => e.stopPropagation()}>
        <header className="ops-head">
          <div>
            <span className="eyebrow">RECURRING TIFFIN ENGINE</span>
            <h3>My Tiffin Subscription</h3>
          </div>
          <button type="button" className="iconbtn" title="Close" onClick={onClose}>
            <X size={18} />
          </button>
        </header>

        <div className="ops-body">
          {!subscription ? (
            <div className="sub-empty-card">
              <Calendar size={28} />
              <h4>No active subscription yet</h4>
              <p>
                Subscribe to Weekly (6 days) or Monthly (24 days) using your current Home & Campus
                route. Skip any holiday without losing meal credits!
              </p>
              <div className="sub-start-btns">
                <button
                  type="button"
                  className="primary"
                  onClick={() => onStartNewPlan('Weekly Tiffin')}
                >
                  Start Weekly · ₹599
                </button>
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => onStartNewPlan('Monthly Tiffin')}
                >
                  Start Monthly · ₹2,199
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="ops-kpis">
                <div className="ops-kpi">
                  <Calendar size={15} />
                  <small>{subscription.planName}</small>
                  <b>
                    {subscription.remainingCredits} / {subscription.totalDays} meals left
                  </b>
                </div>
                <div className="ops-kpi">
                  <Wallet size={15} />
                  <small>Wallet / SLA Credits</small>
                  <b>₹{subscription.walletBalanceRupees}</b>
                </div>
              </div>

              <div className="ops-card">
                <div className="sub-meta-row">
                  <div>
                    <b>{subscription.subCode}</b>
                    <small>
                      {subscription.destinationName} · {subscription.slot}
                    </small>
                    {subscription.returnTiffin && (
                      <small className="return-tag">
                        <RefreshCw size={10} /> Empty dabba return: {subscription.returnSlot}
                      </small>
                    )}
                  </div>
                  <span className={`ops-tag ${subscription.status === 'active' ? 'green' : 'amber'}`}>
                    {subscription.status.toUpperCase()}
                  </span>
                </div>
              </div>

              <section className="ops-section">
                <h4>Upcoming 7-Day Schedule (Click to Skip / Restore)</h4>
                <div className="sub-days-grid">
                  {scheduleDays.map((d) => {
                    const isSkipped = subscription.skippedDates.includes(d);
                    const label = new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', {
                      weekday: 'short',
                      day: 'numeric',
                      month: 'short',
                    });
                    return (
                      <button
                        key={d}
                        type="button"
                        disabled={busy}
                        className={`sub-day-pill ${isSkipped ? 'skipped' : ''}`}
                        onClick={() => handleSkip(d)}
                      >
                        {isSkipped ? <CalendarOff size={12} /> : <Check size={12} />}
                        <span>{label}</span>
                        <small>{isSkipped ? 'SKIPPED' : 'ACTIVE'}</small>
                      </button>
                    );
                  })}
                </div>
              </section>

              {err && <div className="error">{err}</div>}

              <div className="sub-actions">
                <button
                  type="button"
                  className="primary submit"
                  disabled={busy || subscription.status !== 'active' || subscription.remainingCredits <= 0}
                  onClick={handleDispatch}
                >
                  <Send size={15} />
                  Dispatch Next Scheduled Tiffin
                </button>
                <button
                  type="button"
                  className="secondary-btn"
                  disabled={busy}
                  onClick={handlePause}
                >
                  {subscription.status === 'paused' ? (
                    <>
                      <Play size={14} /> Resume Subscription
                    </>
                  ) : (
                    <>
                      <Pause size={14} /> Pause Subscription
                    </>
                  )}
                </button>
              </div>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
