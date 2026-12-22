const BASE32 = '0123456789bcdefghjkmnpqrstuvwxyz';

export function haversineKm(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function haversineMeters(lat1, lng1, lat2, lng2) {
  return haversineKm(lat1, lng1, lat2, lng2) * 1000;
}

export function encodeGeohash(lat, lng, precision = 6) {
  let latMin = -90;
  let latMax = 90;
  let lngMin = -180;
  let lngMax = 180;
  let hash = '';
  let bit = 0;
  let ch = 0;
  let isEven = true;

  while (hash.length < precision) {
    if (isEven) {
      const mid = (lngMin + lngMax) / 2;
      if (lng >= mid) {
        ch |= 1 << (4 - bit);
        lngMin = mid;
      } else {
        lngMax = mid;
      }
    } else {
      const mid = (latMin + latMax) / 2;
      if (lat >= mid) {
        ch |= 1 << (4 - bit);
        latMin = mid;
      } else {
        latMax = mid;
      }
    }
    isEven = !isEven;
    if (bit < 4) {
      bit += 1;
    } else {
      hash += BASE32[ch];
      bit = 0;
      ch = 0;
    }
  }
  return hash;
}

export function buildCorridorKey(date, slot, pickupHash, dropHash) {
  const slotIdx = slot.slice(0, 5).replace(':', '');
  const pCell = pickupHash.slice(0, 5);
  const dCell = dropHash.slice(0, 5);
  return {
    pickupCell: pCell,
    dropCell: dCell,
    corridorKey: `${date}|${slotIdx}|${pCell}|${dCell}`,
    batchCode: `BAT-${date.replaceAll('-', '')}-${slotIdx}-${pCell.toUpperCase()}-${dCell.toUpperCase()}`,
  };
}

export function buildFallbackPolyline(lat1, lng1, lat2, lng2, segments = 24) {
  const points = [];
  const dLat = lat2 - lat1;
  const dLng = lng2 - lng1;
  const perpLat = -dLng * 0.14;
  const perpLng = dLat * 0.14;
  const ctrlLat = (lat1 + lat2) / 2 + perpLat;
  const ctrlLng = (lng1 + lng2) / 2 + perpLng;

  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    const inv = 1 - t;
    const lat = inv * inv * lat1 + 2 * inv * t * ctrlLat + t * t * lat2;
    const lng = inv * inv * lng1 + 2 * inv * t * ctrlLng + t * t * lng2;
    points.push([Number(lat.toFixed(6)), Number(lng.toFixed(6))]);
  }
  return points;
}

export function pointAlongPolyline(polyline, fraction) {
  if (!Array.isArray(polyline) || polyline.length === 0) {
    return null;
  }
  if (fraction <= 0) return polyline[0];
  if (fraction >= 1) return polyline[polyline.length - 1];
  const exact = fraction * (polyline.length - 1);
  const idx = Math.floor(exact);
  const frac = exact - idx;
  const a = polyline[idx];
  const b = polyline[Math.min(polyline.length - 1, idx + 1)];
  return [a[0] + (b[0] - a[0]) * frac, a[1] + (b[1] - a[1]) * frac];
}

export function checkGeofence(actorLat, actorLng, targetLat, targetLng, radiusMeters) {
  const distanceMeters = Math.round(
    haversineMeters(actorLat, actorLng, targetLat, targetLng)
  );
  return {
    allowed: distanceMeters <= radiusMeters,
    distanceMeters,
    radiusMeters,
  };
}

export function roundCoord(n, decimals = 4) {
  return Number(n.toFixed(decimals));
}
