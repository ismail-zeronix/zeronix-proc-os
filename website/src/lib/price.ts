/** "AED 4,399" (no decimals when the price is whole), or null when there is no public price. */
export function formatPrice(price: string | null | undefined, currency = "AED"): string | null {
  const n = Number(price);
  if (price == null || price === "" || !Number.isFinite(n) || n <= 0) return null;
  const whole = Number.isInteger(n);
  return `${currency} ${n.toLocaleString("en-US", { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })}`;
}

/**
 * A unit price for a buyer outside the UAE: the 5% VAT taken out, to the fils, after a reminder offer's percentage. The
 * portal prices the order the same way (store-core.ts exportLines).
 */
export function exportUnit(price: string | number, offerPct = 0): number {
  const after = offerPct ? Math.round(Number(price) * (100 - offerPct)) / 100 : Number(price);
  return Math.round((after * 100) / 1.05) / 100;
}
