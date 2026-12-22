export const PRICING_CONFIG = {
  baseFee: 35,
  perKmRate: 8,
  extraTiffinFee: 10,
  peakSlots: ['12:30 PM – 1:00 PM'],
  peakFee: 0, // Transparently kept at ₹0 for prototype students; configurable
  batchDiscountPerOrder: 8,
};

export function calculateFare({ distanceKm, count, slot, isBatched = false }) {
  const km = Math.max(1, Number(distanceKm) || 6);
  const safeCount = Math.max(1, Math.min(5, Math.floor(Number(count) || 1)));
  const baseFee = PRICING_CONFIG.baseFee;
  const distanceFee = Math.round(km * PRICING_CONFIG.perKmRate);
  const extraTiffinFee = Math.max(0, safeCount - 1) * PRICING_CONFIG.extraTiffinFee;
  const surgeFee = PRICING_CONFIG.peakSlots.includes(slot)
    ? PRICING_CONFIG.peakFee
    : 0;
  const batchDiscount = isBatched ? PRICING_CONFIG.batchDiscountPerOrder : 0;
  const total = Math.max(baseFee, baseFee + distanceFee + extraTiffinFee + surgeFee - batchDiscount);

  return {
    distanceKm: Number(km.toFixed(1)),
    baseFee,
    distanceFee,
    extraTiffinFee,
    surgeFee,
    batchDiscount,
    total,
    perKmRate: PRICING_CONFIG.perKmRate,
    extraTiffinRate: PRICING_CONFIG.extraTiffinFee,
  };
}
