import { useEffect, useState } from 'react';
import {
  Activity,
  Database,
  Layers,
  RefreshCw,
  ShieldAlert,
  Truck,
  X,
  Zap,
} from 'lucide-react';
import { fetchOpsOverview } from '../api';
import type { OpsOverview } from '../types';

interface Props {
  open: boolean;
  onClose: () => void;
}

export function OpsDrawer({ open, onClose }: Props) {
  const [data, setData] = useState<OpsOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      const res = await fetchOpsOverview();
      setData(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load ops metrics.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!open) return;
    load();
    const timer = setInterval(load, 5000);
    return () => clearInterval(timer);
  }, [open]);

  if (!open) return null;

  return (
    <div className="ops-backdrop" onClick={onClose}>
      <aside className="ops-drawer" onClick={(e) => e.stopPropagation()}>
        <header className="ops-head">
          <div>
            <span className="eyebrow">SYSTEM DESIGN & SECURITY TELEMETRY</span>
            <h3>Live Ops Console</h3>
          </div>
          <div className="ops-head-actions">
            <button type="button" className="iconbtn" title="Refresh" onClick={load}>
              <RefreshCw size={15} className={loading ? 'spin' : ''} />
            </button>
            <button type="button" className="iconbtn" title="Close" onClick={onClose}>
              <X size={18} />
            </button>
          </div>
        </header>

        {error && <div className="error">{error}</div>}

        {data && (
          <div className="ops-body">
            {/* Core KPIs */}
            <div className="ops-kpis">
              <div className="ops-kpi">
                <Database size={15} />
                <small>Storage</small>
                <b>{data.mode === 'postgres' ? 'PostgreSQL' : 'Demo Memory'}</b>
              </div>
              <div className="ops-kpi">
                <Activity size={15} />
                <small>SSE Streams</small>
                <b>{data.realtime.activeStreams} live</b>
              </div>
              <div className="ops-kpi">
                <Layers size={15} />
                <small>Batches</small>
                <b>{data.totals.batches} corridors</b>
              </div>
              <div className="ops-kpi">
                <Zap size={15} />
                <small>Outbox Queue</small>
                <b>
                  {data.outbox.pending} pend / {data.outbox.processed} done
                </b>
              </div>
            </div>

            {/* Routing Cache & Circuit Breakers */}
            <section className="ops-section">
              <h4>Routing Cache & Circuit Breakers</h4>
              <div className="ops-card">
                <div className="ops-metrics-inline">
                  <span>
                    Route hit rate: <b>{data.routing.routeCacheHitRate}%</b>
                  </span>
                  <span>
                    Cache: <b>{data.routing.routeCacheSize} routes</b> ·{' '}
                    <b>{data.routing.geocodeCacheSize} places</b>
                  </span>
                  <span>
                    Fallbacks: <b>{data.routing.routeFallbacks}</b>
                  </span>
                </div>
                <div className="breaker-row">
                  {data.routing.breakers.map((b) => (
                    <div key={b.name} className={`breaker-pill breaker-${b.state.toLowerCase()}`}>
                      <span className="dot" />
                      <b>{b.name}</b>
                      <em>{b.state}</em>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* Dabbawala Batches */}
            <section className="ops-section">
              <h4>Dabbawala Geohash Batches ({data.batches.length})</h4>
              <div className="ops-card">
                {data.batches.length === 0 ? (
                  <p className="ops-empty">
                    Book a tiffin to see corridor clustering by geohash cell + time slot.
                  </p>
                ) : (
                  <div className="ops-list">
                    {data.batches.map((b) => (
                      <div key={b.batchCode} className="ops-list-row">
                        <div>
                          <b>{b.batchCode}</b>
                          <small>
                            {b.pickupCell} → {b.dropCell} · {b.slot}
                          </small>
                        </div>
                        <span className={`ops-tag ${b.status === 'clustered' ? 'green' : ''}`}>
                          {b.orderCount}/{b.maxOrders} {b.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            {/* Stage Funnel & Slot Utilization */}
            <section className="ops-section">
              <h4>
                Order Pipeline ({data.totals.totalOrders} total · Slots{' '}
                {data.totals.slotBooked}/{data.totals.slotCapacity})
              </h4>
              <div className="ops-card ops-stages">
                {data.stageCounts.map((s) => (
                  <div key={s.stage} className="ops-stage-row">
                    <span>{s.label}</span>
                    <b>{s.count}</b>
                  </div>
                ))}
              </div>
            </section>

            {/* Partner Fleet */}
            <section className="ops-section">
              <h4>
                <Truck size={13} /> Nearby Fleet (Spatial Lookup)
              </h4>
              <div className="ops-card">
                <div className="ops-list">
                  {data.partners.map((p) => (
                    <div key={p.code} className="ops-list-row">
                      <div>
                        <b>
                          {p.name} ({p.code})
                        </b>
                        <small>{p.vehicle}</small>
                      </div>
                      <span className="ops-tag green">★ {p.rating}</span>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* Security Audit Logs */}
            <section className="ops-section">
              <h4>
                <ShieldAlert size={13} /> Security Audit Log (PII-Free)
              </h4>
              <div className="ops-card">
                {data.recentAudit.length === 0 ? (
                  <p className="ops-empty">No security events logged yet.</p>
                ) : (
                  <div className="ops-list">
                    {data.recentAudit.map((a) => (
                      <div key={a.id} className="ops-list-row">
                        <div>
                          <b>{a.eventType}</b>
                          <small>
                            {a.orderCode || 'system'} · {a.actorRole} ·{' '}
                            {new Date(a.createdAt).toLocaleTimeString()}
                          </small>
                        </div>
                        <span
                          className={`ops-tag ${
                            a.severity === 'critical'
                              ? 'red'
                              : a.severity === 'warn'
                                ? 'amber'
                                : 'green'
                          }`}
                        >
                          {a.severity}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>
        )}
      </aside>
    </div>
  );
}
