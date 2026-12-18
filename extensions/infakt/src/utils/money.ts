// inFakt takes and returns prices as whole grosze. Amounts are parsed digit by digit, because
// Number("19.99") * 100 gives 1998.9999999999998.

/** Reads an amount such as "12.50", "12,50" or "1 234,50". Returns grosze, or null if it is not an amount. */
export function parsePrice(text?: string): number | null {
  const match = /^(\d+)(?:[.,](\d{1,2}))?$/.exec((text ?? "").replace(/\s/g, ""));
  if (!match) return null;

  const [, whole, fraction = ""] = match;
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

/** Formats grosze the way parsePrice reads them, for text fields and the clipboard. */
export function toPriceInput(grosze: number) {
  return (grosze / 100).toFixed(2);
}

/** Reads a positive quantity, fractions included. Returns null for anything else. */
export function parseQuantity(text?: string): number | null {
  const normalized = (text ?? "").trim().replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(normalized)) return null;

  const quantity = Number(normalized);
  return quantity > 0 ? quantity : null;
}

type LineTotalsInput = {
  unitNetPrice: number;
  quantity: number;
  /** A rate such as "23", or a symbol without one: "zw", "np", "oo". */
  taxSymbol?: string | null;
  /** Percentage taken off the unit price. */
  discount?: string | number | null;
};

export function lineTotals({ unitNetPrice, quantity, taxSymbol, discount }: LineTotalsInput) {
  const rate = Number(taxSymbol) || 0;
  const unitPrice = Math.round((unitNetPrice * (100 - (Number(discount) || 0))) / 100);

  const net = Math.round(unitPrice * quantity);
  const gross = Math.round((unitPrice * quantity * (100 + rate)) / 100);

  return { net, tax: gross - net, gross };
}
