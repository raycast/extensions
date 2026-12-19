export const NPR = "NPR";

/** Nepal Rastra Bank's published order. Every bank's rates are shown in this order. */
export const CURRENCY_ORDER = [
  "INR",
  "USD",
  "EUR",
  "GBP",
  "CHF",
  "AUD",
  "CAD",
  "SGD",
  "JPY",
  "CNY",
  "SAR",
  "QAR",
  "THB",
  "AED",
  "MYR",
  "KRW",
  "SEK",
  "DKK",
  "HKD",
  "KWD",
  "BHD",
  "OMR",
];

const ORDER_INDEX = new Map(CURRENCY_ORDER.map((code, i) => [code, i]));

/** Sorts rates into NRB order; currencies NRB doesn't list keep their source order at the end. */
export function inNrbOrder<T extends { code: string }>(items: T[]): T[] {
  const rank = (item: T) => ORDER_INDEX.get(item.code) ?? CURRENCY_ORDER.length;
  return items
    .map((item, i) => ({ item, i }))
    .sort((a, b) => rank(a.item) - rank(b.item) || a.i - b.i)
    .map(({ item }) => item);
}

/** Strips unit suffixes and noise from a source code: `"JPY (10)"` → `"JPY"`. Returns `""` if no ISO-like code. */
export function normalizeCode(raw: string): string {
  const match = raw
    .trim()
    .toUpperCase()
    .match(/^[A-Z]{3}/);
  return match ? match[0] : "";
}

const displayNames = (() => {
  try {
    return new Intl.DisplayNames("en", { type: "currency" });
  } catch {
    return undefined;
  }
})();

/** Human name for a currency code, preferring ICU data and falling back to the source's own name. */
export function currencyName(code: string, fallback?: string): string {
  const known = CURRENCY_INFO[code]?.name;
  if (known) return known;
  const fromIntl = displayNames?.of(code);
  if (fromIntl && fromIntl !== code) return fromIntl;
  return fallback?.trim() || code;
}

/** Flag emoji derived from the code's ISO 3166 prefix (USD → 🇺🇸, EUR → 🇪🇺); 💱 when there is none. */
export function currencyIcon(code: string): string {
  if (!/^[A-Z]{3}$/.test(code) || code.startsWith("X")) return "💱";
  const base = 0x1f1e6 - 65;
  return String.fromCodePoint(base + code.charCodeAt(0), base + code.charCodeAt(1));
}

const formatters = new Map<string, Intl.NumberFormat>();

function formatter(code: string, minDigits: number, maxDigits: number): Intl.NumberFormat {
  const key = `${code}:${minDigits}:${maxDigits}`;
  let fmt = formatters.get(key);
  if (!fmt) {
    const digits = { minimumFractionDigits: minDigits, maximumFractionDigits: maxDigits };
    try {
      fmt = new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: code,
        currencyDisplay: "narrowSymbol",
        ...digits,
      });
    } catch {
      fmt = new Intl.NumberFormat("en-US", digits);
    }
    formatters.set(key, fmt);
  }
  return fmt;
}

/**
 * Two decimals like a bank receipt: `$2,067.72`, `Rs 1,234.50`, `AED 7,593.69`.
 * Amounts under 1 keep up to 4 decimals so they don't round to zero: `$0.0068`.
 */
export function formatMoney(amount: number, code: string, minDigits = 2, maxDigits?: number): string {
  const max = Math.max(minDigits, maxDigits ?? (Math.abs(amount) > 0 && Math.abs(amount) < 1 ? 4 : 2));
  const fmt = formatter(code, minDigits, max);
  const text = fmt.format(amount);
  return fmt.resolvedOptions().style === "currency" ? text : `${code} ${text}`;
}

/** Plain rate number, two decimals as banks quote it: `147.58`, `9.14`. */
export function formatRate(value: number): string {
  return value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Short currency marker for compact places like the menu bar: `$`, `£`, `AED`. */
export function currencySymbol(code: string): string {
  const parts = formatter(code, 0, 0).formatToParts(0);
  return parts.find((p) => p.type === "currency")?.value ?? code;
}

/**
 * Display name and local symbol per currency, in the style shop/payment dashboards use
 * ("Nepalese rupee (Rs) — NPR"). Sentence-case names; symbols as written locally.
 */
const CURRENCY_INFO: Record<string, { name: string; symbol: string }> = {
  AED: { name: "UAE Dirham", symbol: "د.إ" },
  AUD: { name: "Australian Dollar", symbol: "$" },
  BHD: { name: "Bahraini Dinar", symbol: ".د.ب" },
  CAD: { name: "Canadian Dollar", symbol: "$" },
  CHF: { name: "Swiss Franc", symbol: "CHF" },
  CNY: { name: "Chinese Yuan", symbol: "¥" },
  DKK: { name: "Danish Krone", symbol: "kr." },
  EUR: { name: "Euro", symbol: "€" },
  GBP: { name: "UK Pound Sterling", symbol: "£" },
  HKD: { name: "Hong Kong Dollar", symbol: "$" },
  INR: { name: "Indian Rupee", symbol: "₹" },
  JPY: { name: "Japanese Yen", symbol: "¥" },
  KRW: { name: "South Korean Won", symbol: "₩" },
  KWD: { name: "Kuwaiti Dinar", symbol: "د.ك" },
  MYR: { name: "Malaysian Ringgit", symbol: "RM" },
  NPR: { name: "Nepalese Rupee", symbol: "Rs" },
  OMR: { name: "Omani Rial", symbol: "ر.ع." },
  QAR: { name: "Qatari Riyal", symbol: "ر.ق" },
  SAR: { name: "Saudi Riyal", symbol: "ر.س" },
  SEK: { name: "Swedish Krona", symbol: "kr" },
  SGD: { name: "Singapore Dollar", symbol: "$" },
  THB: { name: "Thai Baht", symbol: "฿" },
  USD: { name: "U.S. Dollar", symbol: "$" },
};

/** Dropdown label: "Nepalese Rupee (Rs) — NPR". Unknown codes fall back to ICU name and symbol. */
export function currencyLabel(code: string, fallbackName?: string): string {
  const info = CURRENCY_INFO[code];
  const name = info?.name ?? currencyName(code, fallbackName);
  const symbol = info?.symbol ?? currencySymbol(code);
  return symbol && symbol !== code ? `${name} (${symbol}) — ${code}` : `${name} — ${code}`;
}
