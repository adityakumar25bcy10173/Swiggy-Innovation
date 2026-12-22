export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function interpolatePolyline(
  polyline: [number, number][],
  progress: number
): [number, number] {
  if (!polyline.length) return [12.9716, 77.5946];
  if (progress <= 0) return polyline[0];
  if (progress >= 1) return polyline[polyline.length - 1];
  const exact = progress * (polyline.length - 1);
  const idx = Math.floor(exact);
  const frac = exact - idx;
  const a = polyline[idx];
  const b = polyline[Math.min(polyline.length - 1, idx + 1)];
  return [a[0] + (b[0] - a[0]) * frac, a[1] + (b[1] - a[1]) * frac];
}

export function splitPolyline(
  polyline: [number, number][],
  progress: number
): { travelled: [number, number][]; remaining: [number, number][]; current: [number, number] } {
  if (polyline.length < 2) {
    const pt = polyline[0] || [12.9716, 77.5946];
    return { travelled: [pt], remaining: [pt], current: pt };
  }
  const clamped = Math.max(0, Math.min(1, progress));
  if (clamped <= 0) {
    return { travelled: [polyline[0]], remaining: polyline, current: polyline[0] };
  }
  if (clamped >= 1) {
    const last = polyline[polyline.length - 1];
    return { travelled: polyline, remaining: [last], current: last };
  }
  const exact = clamped * (polyline.length - 1);
  const idx = Math.floor(exact);
  const frac = exact - idx;
  const a = polyline[idx];
  const b = polyline[idx + 1];
  const current: [number, number] = [a[0] + (b[0] - a[0]) * frac, a[1] + (b[1] - a[1]) * frac];
  return {
    travelled: [...polyline.slice(0, idx + 1), current],
    remaining: [current, ...polyline.slice(idx + 1)],
    current,
  };
}

export function nearestPolylineProgress(
  polyline: [number, number][],
  lat: number,
  lng: number
): number {
  if (polyline.length < 2) return 0;
  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < polyline.length; i += 1) {
    const d = haversineKm(lat, lng, polyline[i][0], polyline[i][1]);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  return bestIdx / (polyline.length - 1);
}
