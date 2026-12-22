import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  Check,
  Clock3,
  KeyRound,
  Layers,
  Lock,
  MapPin,
  PackageCheck,
  Pause,
  Play,
  Radio,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Thermometer,
  Truck,
  Users,
  X,
} from 'lucide-react';
import {
  confirmSealIntegrity,
  fetchBookingByToken,
  pushPartnerLocation,
  transitionBookingStatus,
  triggerTripSos,
  verifyBookingOtp,
} from '../api';
import { interpolatePolyline, nearestPolylineProgress } from '../lib/geo';
import type { BookingDTO, BookingSession, DemoOtps, Role } from '../types';
import { RouteMap } from './RouteMap';

interface Props {
  session: BookingSession;
  initialBooking: BookingDTO;
  demoOtps: DemoOtps | null;
  dark: boolean;
  onClose: () => void;
  onNotify: (msg: string) => void;
  onRoleSwitch: (role: Role) => void;
  onBookingUpdate: (booking: BookingDTO) => void;
  onCancelAndReset: () => void;
}

const STAGE_LABELS = [
  'Booking confirmed',
  'Partner assigned',
  'Arriving at pickup',
  'Tiffin collected',
  'Out for delivery',
  'Delivered successfully',
];
const STAGE_ICONS = [Check, Users, MapPin, PackageCheck, Truck, ShieldCheck];

export function TrackingModal({
  session,
  initialBooking,
  demoOtps,
  dark,
  onClose,
  onNotify,
  onRoleSwitch,
  onBookingUpdate,
  onCancelAndReset,
}: Props) {
  const [booking, setBooking] = useState<BookingDTO>(initialBooking);
  const [sseConnected, setSseConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [sealInput, setSealInput] = useState(
    initialBooking.security.sealCode || `SEAL-${initialBooking.orderCode.slice(-4)}`
  );
  const [showAudit, setShowAudit] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [riderProgress, setRiderProgress] = useState(() =>
    initialBooking.statusIndex >= 5 ? 1 : initialBooking.statusIndex === 4 ? 0.52 : 0
  );
  const [riderCoords, setRiderCoords] = useState<[number, number] | null>(
    initialBooking.partner ? [initialBooking.partner.lat, initialBooking.partner.lng] : null
  );
  const simTimerRef = useRef<number | null>(null);

  const activeToken =
    (session.activeRole === 'sender'
      ? session.tokens.senderToken
      : session.activeRole === 'recipient'
        ? session.tokens.recipientToken
        : session.tokens.partnerToken) || '';

  const partnerToken = session.tokens.partnerToken || '';

  // Sync fresh DTO whenever role/token changes
  useEffect(() => {
    if (!activeToken) return;
    fetchBookingByToken(activeToken)
      .then((res) => {
        setBooking(res.booking);
        onBookingUpdate(res.booking);
      })
      .catch((e) => setErr(e.message));
  }, [activeToken]);

  // Real-time Server-Sent Events (SSE) subscription
  useEffect(() => {
    if (!activeToken) return;
    const es = new EventSource(`/api/bookings/${encodeURIComponent(activeToken)}/stream`);

    es.onopen = () => setSseConnected(true);
    es.onerror = () => setSseConnected(false);

    const refresh = async () => {
      try {
        const res = await fetchBookingByToken(activeToken);
        setBooking(res.booking);
        onBookingUpdate(res.booking);
      } catch {
        // Ignore transient network errors during SSE reconnect
      }
    };

    es.addEventListener('snapshot', (e) => {
      try {
        const payload = JSON.parse((e as MessageEvent).data);
        if (payload.booking) {
          setBooking(payload.booking);
          onBookingUpdate(payload.booking);
        }
      } catch {
        // ignore
      }
    });
    es.addEventListener('status_change', refresh);
    es.addEventListener('otp_verified', refresh);
    es.addEventListener('seal_update', refresh);
    es.addEventListener('sos_alert', refresh);
    es.addEventListener('rider_location', (e) => {
      try {
        const payload = JSON.parse((e as MessageEvent).data);
        const lat = payload?.data?.lat;
        const lng = payload?.data?.lng;
        if (typeof lat === 'number' && typeof lng === 'number') {
          setRiderCoords([lat, lng]);
          if (booking.routePolyline.length >= 2) {
            setRiderProgress(nearestPolylineProgress(booking.routePolyline, lat, lng));
          }
        }
      } catch {
        // ignore
      }
    });

    return () => {
      es.close();
      setSseConnected(false);
    };
  }, [activeToken, booking.routePolyline.length]);

  // Keep progress indicator coherent with statusIndex when not actively auto-driving
  useEffect(() => {
    if (simulating) return;
    if (booking.statusIndex <= 2) {
      setRiderProgress(0);
    } else if (booking.statusIndex === 3) {
      setRiderProgress(0.03);
      setRiderCoords([booking.pickupLat, booking.pickupLng]);
    } else if (booking.statusIndex === 5) {
      setRiderProgress(1);
      setRiderCoords([booking.dropLat, booking.dropLng]);
    }
  }, [booking.statusIndex, booking.pickupLat, booking.pickupLng, booking.dropLat, booking.dropLng, simulating]);

  // Auto-simulate live delivery partner gliding along real OSRM road polyline
  useEffect(() => {
    if (!simulating) {
      if (simTimerRef.current) clearInterval(simTimerRef.current);
      simTimerRef.current = null;
      return;
    }
    if (booking.statusIndex !== 4 || booking.routePolyline.length < 2) {
      setSimulating(false);
      return;
    }

    let progress = Math.max(0.04, riderProgress >= 0.98 ? 0.04 : riderProgress);
    simTimerRef.current = window.setInterval(async () => {
      progress = Math.min(1, progress + 0.06);
      const pt = interpolatePolyline(booking.routePolyline, progress);
      setRiderProgress(progress);
      setRiderCoords(pt);

      if (partnerToken) {
        try {
          await pushPartnerLocation(partnerToken, pt[0], pt[1]);
        } catch {
          // Non-fatal in demo
        }
      }

      if (progress >= 1) {
        setSimulating(false);
        onNotify('Partner arrived at campus gate! Verify Drop OTP to complete handoff.');
      }
    }, 900);

    return () => {
      if (simTimerRef.current) clearInterval(simTimerRef.current);
    };
  }, [simulating, booking.statusIndex, booking.routePolyline, partnerToken]);

  const remainingKm = useMemo(() => {
    if (booking.statusIndex >= 5) return 0;
    if (booking.statusIndex < 3) return booking.distanceKm;
    return Number((booking.distanceKm * (1 - riderProgress)).toFixed(1));
  }, [booking.distanceKm, booking.statusIndex, riderProgress]);

  const remainingEta = useMemo(() => {
    if (booking.statusIndex >= 5) return 0;
    if (booking.statusIndex < 3) return booking.durationMin;
    return Math.max(1, Math.round(booking.durationMin * (1 - riderProgress)));
  }, [booking.durationMin, booking.statusIndex, riderProgress]);

  const nextStatus = booking.statusIndex < 5 ? booking.statusIndex + 1 : null;

  async function handleTransition(
    targetStatus: number,
    options?: { lat?: number; lng?: number; otp?: string; sealCode?: string; reason?: string }
  ) {
    setErr('');
    setBusy(true);
    try {
      const res = await transitionBookingStatus(activeToken, {
        statusIndex: targetStatus,
        ...options,
      });
      setBooking(res.booking);
      onBookingUpdate(res.booking);
      if (res.booking.partner) {
        setRiderCoords([res.booking.partner.lat, res.booking.partner.lng]);
      }
      if (targetStatus === 5) onNotify('Drop OTP verified! Delivered with love.');
      else if (targetStatus === 6) {
        onNotify('Booking cancelled and slot capacity released.');
        onCancelAndReset();
      } else {
        onNotify(`Order moved to: ${res.status}`);
      }
      setOtpInput('');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Status transition failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyOtp(kind: 'pickup' | 'drop') {
    setErr('');
    setBusy(true);
    try {
      const res = await verifyBookingOtp(activeToken, kind, otpInput.trim());
      setBooking(res.booking);
      onBookingUpdate(res.booking);
      setOtpInput('');
      onNotify(`${kind === 'pickup' ? 'Pickup' : 'Delivery'} OTP verified securely.`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'OTP verification failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleTestOutsideGeofence() {
    setErr('');
    setBusy(true);
    try {
      // Push GPS ~2.2 km away so backend geofence validator actively rejects!
      const farLat = booking.statusIndex === 2 ? booking.pickupLat + 0.02 : booking.dropLat + 0.02;
      const farLng = booking.statusIndex === 2 ? booking.pickupLng + 0.02 : booking.dropLng + 0.02;
      await transitionBookingStatus(activeToken, {
        statusIndex: booking.statusIndex + 1,
        lat: farLat,
        lng: farLng,
        sealCode: sealInput,
      });
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Geofence blocked this action.');
    } finally {
      setBusy(false);
    }
  }

  async function handleShareLiveTrip() {
    const shareToken = session.tokens.recipientToken || activeToken;
    const shareUrl = `${window.location.origin}${window.location.pathname}?track=${encodeURIComponent(shareToken)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      onNotify('Read-only recipient tracking link copied!');
    } catch {
      onNotify(`Share URL ready: ?track=${shareToken.slice(0, 10)}…`);
    }
  }

  async function handleSos() {
    setErr('');
    setBusy(true);
    try {
      await triggerTripSos(activeToken, 'SOS triggered by user on live tracking screen.');
      const fresh = await fetchBookingByToken(activeToken);
      setBooking(fresh.booking);
      onNotify('SOS alert logged & flagged in Ops Audit Log.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not trigger SOS.');
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmSeal(intact: boolean) {
    setErr('');
    setBusy(true);
    try {
      await confirmSealIntegrity(activeToken, intact);
      const fresh = await fetchBookingByToken(activeToken);
      setBooking(fresh.booking);
      onNotify(
        intact
          ? `Seal ${booking.security.sealCode} confirmed intact.`
          : 'Tamper alert logged in Security Audit Log!'
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Seal confirmation failed.');
    } finally {
      setBusy(false);
    }
  }

  const hasMultipleRoles =
    Boolean(session.tokens.senderToken) &&
    Boolean(session.tokens.recipientToken) &&
    Boolean(session.tokens.partnerToken);

  const sla = booking.thermalSla;
  const slaPercent = sla.active
    ? Math.max(0, Math.min(100, (sla.remainingMinutes / sla.windowMinutes) * 100))
    : booking.statusIndex === 5
      ? 100
      : 0;

  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal modal-wide" onClick={(e) => e.stopPropagation()}>
        <button className="close" aria-label="Close tracker" onClick={onClose}>
          <X />
        </button>

        <div className="modalhead">
          <div className="modal-badges">
            <span className="orderid">ORDER · {booking.orderCode}</span>
            <span className={`sse-pill ${sseConnected ? 'online' : ''}`}>
              <Radio size={11} />
              {sseConnected ? 'SSE LIVE' : 'RECONNECTING'}
            </span>
            {booking.batch && (
              <span className="batch-pill" title="Dabbawala geohash corridor batch">
                <Layers size={11} />
                {booking.batch.orderCount}/{booking.batch.maxOrders} BATCH
              </span>
            )}
          </div>
          <h2>
            {booking.statusIndex === 5
              ? 'Delivered with love.'
              : booking.statusIndex === 6
                ? 'Booking cancelled.'
                : 'Your tiffin is live.'}
          </h2>
          <p>
            Real {booking.routeSource === 'osrm' ? 'OSRM road route' : 'estimated route'} ·
            Geofence {booking.security.geofenceRadiusMeters} m · Phones masked
          </p>
        </div>

        {/* Role-Based Access Control Switcher */}
        {hasMultipleRoles && (
          <div className="role-switcher" role="tablist" aria-label="Switch RBAC view">
            {(['sender', 'recipient', 'partner'] as Role[]).map((r) => (
              <button
                key={r}
                type="button"
                role="tab"
                aria-selected={session.activeRole === r}
                className={session.activeRole === r ? 'active' : ''}
                onClick={() => {
                  setErr('');
                  setOtpInput('');
                  onRoleSwitch(r);
                }}
              >
                <Lock size={11} />
                {r === 'partner' ? 'Partner (Demo)' : r === 'sender' ? 'Sender' : 'Recipient'}
              </button>
            ))}
          </div>
        )}

        {/* Real Interactive Leaflet Map */}
        <div className="tracker-map-wrap">
          <RouteMap
            pickup={[booking.pickupLat, booking.pickupLng]}
            drop={[booking.dropLat, booking.dropLng]}
            polyline={booking.routePolyline}
            dark={dark}
            height={250}
            compact
            showRider={booking.statusIndex >= 1 && booking.statusIndex < 6}
            riderProgress={riderProgress}
            riderCoords={booking.statusIndex <= 2 ? riderCoords : riderCoords || undefined}
            showGeofence
            geofenceRadiusMeters={booking.security.geofenceRadiusMeters}
            labelPickup={`Pickup · ${booking.pickupGeohash}`}
            labelDrop={`${booking.destinationName} · ${booking.dropGeohash}`}
          />
          <div className="map-telemetry-bar">
            <span>
              <Clock3 size={13} />
              {booking.statusIndex === 5
                ? 'Arrived safely'
                : booking.statusIndex === 6
                  ? 'Cancelled'
                  : `~${remainingEta} min ETA`}
            </span>
            <b>{remainingKm.toFixed(1)} km left</b>
            {booking.statusIndex === 4 && (
              <button
                type="button"
                className="sim-btn"
                onClick={() => setSimulating((s) => !s)}
              >
                {simulating ? <Pause size={12} /> : <Play size={12} />}
                {simulating ? 'Pause ride' : 'Auto-drive route'}
              </button>
            )}
          </div>
        </div>

        {/* Thermal / Freshness SLA Bar */}
        {booking.statusIndex >= 3 && booking.statusIndex < 6 && (
          <div className={`sla-card sla-${sla.state}`}>
            <div className="sla-head">
              <span>
                <Thermometer size={14} />
                <b>Thermal SLA</b> ({sla.windowMinutes}-min warm window)
              </span>
              <strong>
                {sla.state === 'completed'
                  ? 'Delivered warm'
                  : `${sla.remainingMinutes} min remaining`}
              </strong>
            </div>
            <div className="sla-track">
              <div className="sla-fill" style={{ width: `${slaPercent}%` }} />
            </div>
          </div>
        )}

        {/* SOS Alert Banner */}
        {booking.security.sosActive && (
          <div className="sos-banner">
            <ShieldAlert size={16} />
            <span>
              <b>SOS Active</b> — Emergency alert dispatched & logged in Security Audit Trail.
            </span>
          </div>
        )}

        {/* Horizontal/Compact 6-Stage FSM Progress */}
        <div className="trackroute-grid">
          <div className="trackroute">
            <div className="trackline">
              <span
                style={{
                  height: `${Math.min(5, booking.statusIndex) * 20}%`,
                }}
              />
            </div>
            {STAGE_LABELS.map((label, i) => {
              const Icon = STAGE_ICONS[i];
              const isDone = booking.statusIndex < 6 && i <= booking.statusIndex;
              const isCurrent = booking.statusIndex === i;
              return (
                <div
                  className={`trackstage ${isDone ? 'done' : ''} ${isCurrent ? 'current' : ''}`}
                  key={label}
                >
                  <span>
                    <Icon size={14} />
                  </span>
                  <b>{label}</b>
                  {isCurrent && <small>NOW</small>}
                </div>
              );
            })}
          </div>

          <div className="track-side">
            <div className="partnerbox">
              <span className="partnerface">🧑🏽</span>
              <span>
                <b>
                  {booking.partner ? booking.partner.name : 'Assigning nearby rider…'}
                </b>
                <small>
                  {booking.partner
                    ? `⭐ ${booking.partner.rating} · ${booking.partner.vehicle}`
                    : 'Nearest partner via Haversine spatial lookup'}
                </small>
              </span>
            </div>

            <div className="trackaddresses">
              <div>
                <MapPin size={14} />
                <span>
                  <small>
                    PICKUP · {booking.pickupName} ({booking.pickupPhoneMasked})
                  </small>
                  <b>{booking.pickupAddress}</b>
                </span>
              </div>
              <ArrowDown size={13} />
              <div>
                <MapPin size={14} />
                <span>
                  <small>
                    DROP · {booking.recipientName} ({booking.recipientPhoneMasked})
                  </small>
                  <b>
                    {booking.destinationName} · {booking.dropAddress}
                  </b>
                </span>
              </div>
            </div>

            <div className="trackmeta-card">
              <div>
                <small>Corridor Batch</small>
                <b>{booking.batch?.batchCode.slice(0, 22) || 'Unbatched'}…</b>
              </div>
              <div>
                <small>Fare (Server-verified)</small>
                <b>₹{booking.price}</b>
              </div>
            </div>
          </div>
        </div>

        {/* Security Handoff & OTPs */}
        {demoOtps && (session.activeRole === 'sender' || session.activeRole === 'recipient') && booking.statusIndex < 5 && (
          <div className="otp-demo-box">
            <KeyRound size={15} />
            <div>
              {session.activeRole === 'sender' && (
                <span>
                  <b>Sender Pickup OTP (share with rider at door):</b>{' '}
                  <code>{demoOtps.pickupOtp}</code>
                  {booking.security.pickupOtpVerified && <em className="verified-tag">VERIFIED</em>}
                </span>
              )}
              {session.activeRole === 'recipient' && (
                <span>
                  <b>Recipient Drop OTP (share on delivery):</b>{' '}
                  <code>{demoOtps.dropOtp}</code>
                  {booking.security.dropOtpVerified && <em className="verified-tag">VERIFIED</em>}
                </span>
              )}
              <small>Hashed with scrypt in backend DB. Shown once in memory for demo.</small>
            </div>
          </div>
        )}

        {/* Tamper-Evident Seal verification for Recipient */}
        {session.activeRole === 'recipient' &&
          booking.security.sealCode &&
          booking.statusIndex >= 3 && (
            <div className="seal-box">
              <div>
                <ShieldCheck size={16} />
                <span>
                  <b>Tamper-Evident Seal:</b> <code>{booking.security.sealCode}</code>
                  <small>
                    {booking.security.sealConfirmedByRecipient
                      ? 'Seal verified intact by recipient.'
                      : 'Check the physical sticker on the tiffin before accepting.'}
                  </small>
                </span>
              </div>
              {!booking.security.sealConfirmedByRecipient && (
                <div className="seal-actions">
                  <button type="button" disabled={busy} onClick={() => handleConfirmSeal(true)}>
                    Seal intact
                  </button>
                  <button
                    type="button"
                    className="danger-outline"
                    disabled={busy}
                    onClick={() => handleConfirmSeal(false)}
                  >
                    Tampered
                  </button>
                </div>
              )}
            </div>
          )}

        {/* Partner Controls with Strict OTP, Seal & Geofence Checks */}
        {session.activeRole === 'partner' && booking.statusIndex < 5 && (
          <div className="partner-console">
            <div className="console-title">
              <ShieldCheck size={14} />
              <b>Partner FSM Console</b>
              <span>Strict server-side RBAC + Geofence + OTP</span>
            </div>

            {booking.statusIndex === 2 && !booking.security.pickupOtpVerified && (
              <div className="otp-form-row">
                <input
                  value={otpInput}
                  onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="Enter 6-digit Pickup OTP"
                  maxLength={6}
                />
                <button
                  type="button"
                  disabled={busy || otpInput.length !== 6}
                  onClick={() => handleVerifyOtp('pickup')}
                >
                  Verify Pickup OTP
                </button>
              </div>
            )}

            {booking.statusIndex === 2 && (
              <div className="otp-form-row">
                <input
                  value={sealInput}
                  onChange={(e) => setSealInput(e.target.value.toUpperCase())}
                  placeholder="Tamper-evident seal ID (e.g. SEAL-4821)"
                />
                <span className="hint-badge">Seal ID</span>
              </div>
            )}

            {booking.statusIndex === 4 && !booking.security.dropOtpVerified && (
              <div className="otp-form-row">
                <input
                  value={otpInput}
                  onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="Enter 6-digit Drop OTP"
                  maxLength={6}
                />
                <button
                  type="button"
                  disabled={busy || otpInput.length !== 6}
                  onClick={() => handleVerifyOtp('drop')}
                >
                  Verify Drop OTP
                </button>
              </div>
            )}

            {err && <div className="error">{err}</div>}

            <div className="console-actions">
              {nextStatus !== null && (
                <button
                  type="button"
                  className="primary submit"
                  disabled={busy}
                  onClick={() => {
                    if (booking.statusIndex === 2) {
                      handleTransition(3, {
                        lat: booking.pickupLat,
                        lng: booking.pickupLng,
                        sealCode: sealInput,
                      });
                    } else if (booking.statusIndex === 4) {
                      handleTransition(5, {
                        lat: booking.dropLat,
                        lng: booking.dropLng,
                      });
                    } else {
                      handleTransition(nextStatus);
                    }
                  }}
                >
                  {booking.statusIndex === 0 && 'Assign nearest partner (Atomic)'}
                  {booking.statusIndex === 1 && 'Head to pickup location'}
                  {booking.statusIndex === 2 && 'Collect tiffin (OTP + Geofence + Seal)'}
                  {booking.statusIndex === 3 && 'Start delivery (Start Thermal SLA)'}
                  {booking.statusIndex === 4 && 'Complete handoff (Drop OTP + Geofence)'}
                  <ArrowRight size={16} />
                </button>
              )}

              {(booking.statusIndex === 2 || booking.statusIndex === 4) && (
                <button
                  type="button"
                  className="ghost-danger"
                  disabled={busy}
                  onClick={handleTestOutsideGeofence}
                >
                  <AlertTriangle size={13} />
                  Test outside {booking.security.geofenceRadiusMeters}m geofence
                </button>
              )}
            </div>
            {demoOtps && (booking.statusIndex === 2 || booking.statusIndex === 4) && (
              <small className="demo-autofill">
                Demo helper —{' '}
                <button
                  type="button"
                  onClick={() =>
                    setOtpInput(booking.statusIndex === 2 ? demoOtps.pickupOtp : demoOtps.dropOtp)
                  }
                >
                  autofill {booking.statusIndex === 2 ? 'Pickup' : 'Drop'} OTP
                </button>
              </small>
            )}
          </div>
        )}

        {/* Non-partner error display */}
        {session.activeRole !== 'partner' && err && <div className="error">{err}</div>}

        {/* Delivered confirmation card */}
        {booking.statusIndex === 5 && (
          <div className="handoff">
            <ShieldCheck size={20} />
            <span>
              <b>Verified OTP handoff completed</b>
              <small>
                Seal {booking.security.sealCode || 'verified'} · Recipient{' '}
                {booking.recipientName} ({booking.recipientPhoneMasked})
              </small>
            </span>
            <Check size={17} />
          </div>
        )}

        {/* Bottom Utility Actions */}
        <div className="modal-utility-row">
          <button type="button" className="util-btn" onClick={handleShareLiveTrip}>
            <Share2 size={13} />
            Share live trip
          </button>
          <button type="button" className="util-btn" onClick={() => setShowAudit((v) => !v)}>
            <Layers size={13} />
            {showAudit ? 'Hide' : 'Show'} event log ({booking.events.length})
          </button>
          {(session.activeRole === 'sender' || session.activeRole === 'recipient') &&
            booking.statusIndex < 5 && (
              <button
                type="button"
                className="util-btn util-danger"
                disabled={busy || booking.security.sosActive}
                onClick={handleSos}
              >
                <ShieldAlert size={13} />
                {booking.security.sosActive ? 'SOS active' : 'SOS'}
              </button>
            )}
          {session.activeRole === 'sender' && booking.statusIndex <= 2 && (
            <button
              type="button"
              className="util-btn util-danger"
              disabled={busy}
              onClick={() => handleTransition(6, { reason: 'Cancelled by sender before pickup.' })}
            >
              Cancel order
            </button>
          )}
        </div>

        {/* Append-Only Event Sourcing Log */}
        {showAudit && (
          <div className="event-log-box">
            {booking.events.map((ev) => (
              <div key={ev.id} className="event-log-row">
                <span className="ev-time">
                  {new Date(ev.createdAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  })}
                </span>
                <b>{ev.stageLabel}</b>
                <em>{ev.actorRole}</em>
                <small>{ev.note}</small>
              </div>
            ))}
          </div>
        )}

        <button className="textbutton" onClick={onClose}>
          Back to booking page
        </button>
      </div>
    </div>
  );
}
