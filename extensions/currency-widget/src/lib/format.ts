const ISO_CURRENCIES = new Set(Intl.supportedValuesOf("currency"));

function isIsoCurrency(code: string): boolean {
  return ISO_CURRENCIES.has(code);
}

/** Precision shared by the displayed and the copied number, so both round the same way. */
function precision(value: number, code: string): Intl.NumberFormatOptions {
  if (Math.abs(value) < 1) return { maximumSignificantDigits: 4 };
  if (isIsoCurrency(code)) {
    // The currency's own minor units: 0 for JPY/KRW, 2 for EUR/USD.
    const { maximumFractionDigits } = new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: code,
    }).resolvedOptions();
    return { minimumFractionDigits: maximumFractionDigits, maximumFractionDigits };
  }
  return { maximumFractionDigits: 2 };
}

/** Short symbol for an ISO currency: "$", "¥", "₩", "€", "CA$", "CHF". */
function currencySymbol(code: string): string {
  const parts = new Intl.NumberFormat("en-US", { style: "currency", currency: code }).formatToParts(0);
  return parts.find((part) => part.type === "currency")?.value ?? code;
}

/**
 * Symbol in front like Raycast's calculator, separators from the system region:
 * "₩1.423", "$173,84", "CHF 12,50", "0,00002319 BTC" on a German-region Mac.
 */
export function formatMoney(value: number, code: string): string {
  const number = new Intl.NumberFormat(undefined, precision(value, code)).format(value);
  if (!isIsoCurrency(code)) return `${number} ${code}`;
  const symbol = currencySymbol(code);
  return /^[A-Za-z]+$/.test(symbol) ? `${symbol} ${number}` : `${symbol}${number}`;
}

/** The same number as formatMoney, without symbol or grouping: "1423", "173,84", "0,00002319". */
export function formatNumber(value: number, code: string): string {
  return new Intl.NumberFormat(undefined, { useGrouping: false, ...precision(value, code) }).format(value);
}

/** The configured amount as typed: "1", "250,5", and significant digits for tiny crypto amounts. */
export function formatAmount(value: number): string {
  return new Intl.NumberFormat(
    undefined,
    Math.abs(value) < 1 ? { maximumSignificantDigits: 8 } : { maximumFractionDigits: 8 },
  ).format(value);
}

const names = new Intl.DisplayNames(["en"], { type: "currency" });

/** "Euro" for EUR; crypto codes fall back to the code itself. */
export function currencyName(code: string): string {
  if (!isIsoCurrency(code)) return code;
  try {
    return names.of(code) ?? code;
  } catch {
    return code;
  }
}

export function formatTime(timestamp: number): string {
  return new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" }).format(timestamp);
}
