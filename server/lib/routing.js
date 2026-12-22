import { BENGALURU_CENTER, BENGALURU_HUBS } from './constants.js';
import { buildFallbackPolyline, haversineKm, roundCoord } from './geo.js';

const OSRM_BASE_URL = (process.env.OSRM_BASE_URL || 'https://router.project-osrm.org').replace(/\/$/, '');
const PHOTON_BASE_URL = (process.env.PHOTON_BASE_URL || 'https://photon.komoot.io').replace(/\/$/, '');

const ROUTE_CACHE_TTL_MS = 60 * 60 * 1000;
const GEOCODE_CACHE_TTL_MS = 15 * 60 * 1000;
const MAX_CACHE_ENTRIES = 250;

class CircuitBreaker {
  constructor(name, threshold = 3, openMs = 60_000) {
    this.name = name;
    this.threshold = threshold;
    this.openMs = openMs;
    this.failures = 0;
    this.openUntil = 0;
    this.lastError = null;
  }

  canRequest() {
    if (Date.now() < this.openUntil) return false;
    if (this.openUntil && Date.now() >= this.openUntil) {
      // Half-open probe allowed
      this.openUntil = 0;
    }
    return true;
  }

  onSuccess() {
    this.failures = 0;
    this.openUntil = 0;
    this.lastError = null;
  }

  onFailure(err) {
    this.failures += 1;
    this.lastError = err?.message || String(err);
    if (this.failures >= this.threshold) {
      this.openUntil = Date.now() + this.openMs;
    }
  }

  status() {
    const isOpen = Date.now() < this.openUntil;
    return {
      name: this.name,
      state: isOpen ? 'OPEN' : this.failures > 0 ? 'HALF_OPEN' : 'CLOSED',
      failures: this.failures,
      openSecondsRemaining: isOpen ? Math.ceil((this.openUntil - Date.now()) / 1000) : 0,
      lastError: this.lastError,
    };
  }
}

const routeCache = new Map();
const geocodeCache = new Map();
const routeBreaker = new CircuitBreaker('osrm-routing', 3, 60_000);
const geocodeBreaker = new CircuitBreaker('photon-geocode', 3, 60_000);

const stats = {
  routeHits: 0,
  routeMisses: 0,
  routeFallbacks: 0,
  geocodeHits: 0,
  geocodeMisses: 0,
};

function pruneCache(cache) {
  if (cache.size <= MAX_CACHE_ENTRIES) return;
  const oldestKey = cache.keys().next().value;
  if (oldestKey) cache.delete(oldestKey);
}

function getCached(cache, key) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.value;
}

function setCached(cache, key, value, ttlMs) {
  pruneCache(cache);
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

async function fetchJsonWithTimeout(url, timeoutMs = 4500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'SwiggyTiffinPrototype/2.0 (hackathon demo)',
      },
    });
    if (!res.ok) {
      throw new Error(`Upstream HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export async function resolveRoute(pickupLat, pickupLng, dropLat, dropLng) {
  const key = [
    roundCoord(pickupLat, 4),
    roundCoord(pickupLng, 4),
    roundCoord(dropLat, 4),
    roundCoord(dropLng, 4),
  ].join('|');

  const cached = getCached(routeCache, key);
  if (cached) {
    stats.routeHits += 1;
    return { ...cached, cached: true };
  }
  stats.routeMisses += 1;

  if (routeBreaker.canRequest()) {
    try {
      const url = `${OSRM_BASE_URL}/route/v1/driving/${pickupLng},${pickupLat};${dropLng},${dropLat}?overview=full&geometries=geojson`;
      const data = await fetchJsonWithTimeout(url, 4500);
      const route = data?.routes?.[0];
      if (route?.geometry?.coordinates?.length >= 2) {
        const polyline = route.geometry.coordinates.map(([lng, lat]) => [
          Number(lat.toFixed(6)),
          Number(lng.toFixed(6)),
        ]);
        const distanceKm = Math.max(0.5, Number((route.distance / 1000).toFixed(1)));
        // Adjust slightly for typical Bengaluru two-wheeler lunch traffic
        const durationMin = Math.max(5, Math.round(route.duration / 60) + 4);
        const result = {
          distanceKm,
          durationMin,
          polyline,
          source: 'osrm',
          cached: false,
        };
        routeBreaker.onSuccess();
        setCached(routeCache, key, result, ROUTE_CACHE_TTL_MS);
        return result;
      }
      throw new Error('OSRM returned empty geometry');
    } catch (err) {
      routeBreaker.onFailure(err);
    }
  }

  stats.routeFallbacks += 1;
  const straightKm = haversineKm(pickupLat, pickupLng, dropLat, dropLng);
  const distanceKm = Math.max(1.2, Number((straightKm * 1.28).toFixed(1)));
  const durationMin = Math.max(8, Math.round(distanceKm * 3.4) + 5);
  const fallback = {
    distanceKm,
    durationMin,
    polyline: buildFallbackPolyline(pickupLat, pickupLng, dropLat, dropLng, 28),
    source: 'fallback',
    cached: false,
  };
  setCached(routeCache, key, fallback, 2 * 60 * 1000);
  return fallback;
}

function searchLocalHubs(query) {
  const q = query.trim().toLowerCase();
  return BENGALURU_HUBS.filter(
    (h) =>
      h.name.toLowerCase().includes(q) ||
      h.label.toLowerCase().includes(q) ||
      h.area.toLowerCase().includes(q)
  ).map((h) => ({
    name: h.name,
    label: h.label,
    lat: h.lat,
    lng: h.lng,
    source: 'preset',
  }));
}

export async function geocodePlaces(query, biasLat = BENGALURU_CENTER.lat, biasLng = BENGALURU_CENTER.lng) {
  const key = `${query.trim().toLowerCase()}|${roundCoord(biasLat, 2)}|${roundCoord(biasLng, 2)}`;
  const cached = getCached(geocodeCache, key);
  if (cached) {
    stats.geocodeHits += 1;
    return { results: cached, cached: true };
  }
  stats.geocodeMisses += 1;

  const localMatches = searchLocalHubs(query);
  let remoteMatches = [];

  if (geocodeBreaker.canRequest()) {
    try {
      const encoded = encodeURIComponent(query);
      const url = `${PHOTON_BASE_URL}/api/?q=${encoded}&lat=${biasLat}&lon=${biasLng}&limit=5&lang=en`;
      const data = await fetchJsonWithTimeout(url, 3800);
      const features = Array.isArray(data?.features) ? data.features : [];
      remoteMatches = features
        .filter((f) => Array.isArray(f?.geometry?.coordinates))
        .map((f) => {
          const [lng, lat] = f.geometry.coordinates;
          const p = f.properties || {};
          const parts = [p.name, p.street, p.district || p.suburb, p.city || p.county, p.state]
            .filter(Boolean)
            .filter((v, idx, arr) => arr.indexOf(v) === idx);
          return {
            name: p.name || parts[0] || query,
            label: parts.join(', '),
            lat: Number(lat.toFixed(6)),
            lng: Number(lng.toFixed(6)),
            source: 'photon',
          };
        })
        .filter((r) => r.lat >= 8 && r.lat <= 37 && r.lng >= 68 && r.lng <= 97);
      geocodeBreaker.onSuccess();
    } catch (err) {
      geocodeBreaker.onFailure(err);
    }
  }

  const combined = [...localMatches, ...remoteMatches];
  const deduped = [];
  for (const item of combined) {
    const duplicate = deduped.some(
      (d) => haversineKm(d.lat, d.lng, item.lat, item.lng) < 0.08 && d.name.toLowerCase() === item.name.toLowerCase()
    );
    if (!duplicate) deduped.push(item);
    if (deduped.length >= 6) break;
  }

  setCached(geocodeCache, key, deduped, GEOCODE_CACHE_TTL_MS);
  return { results: deduped, cached: false };
}

export function getRoutingHealth() {
  const totalRoute = stats.routeHits + stats.routeMisses;
  return {
    routeCacheSize: routeCache.size,
    geocodeCacheSize: geocodeCache.size,
    routeCacheHitRate: totalRoute > 0 ? Math.round((stats.routeHits / totalRoute) * 100) : 0,
    routeHits: stats.routeHits,
    routeMisses: stats.routeMisses,
    routeFallbacks: stats.routeFallbacks,
    geocodeHits: stats.geocodeHits,
    geocodeMisses: stats.geocodeMisses,
    breakers: [routeBreaker.status(), geocodeBreaker.status()],
  };
}
