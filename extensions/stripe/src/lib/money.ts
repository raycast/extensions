/**
 * Money helpers. Stripe amounts are integers in the currency's minor unit, and not every currency has two
 * decimals. Never divide by 100 directly: use these.
 *
 * Exponents follow Stripe's docs (https://docs.stripe.com/currencies#zero-decimal and #three-decimal).
 * No Raycast imports here, so this module is unit tested and shared by commands, widgets and AI tools.
 */

/** Currencies Stripe treats as having no minor unit: the amount is in whole units. */
export const ZERO_DECIMAL_CURRENCIES = new Set([
  "bif",
  "clp",
  "djf",
  "gnf",
  "jpy",
  "kmf",
  "krw",
  "mga",
  "pyg",
  "rwf",
  "ugx",
  "vnd",
  "vuv",
  "xaf",
  "xof",
  "xpf",
]);

/** Currencies Stripe treats as having three decimals. */
export const THREE_DECIMAL_CURRENCIES = new Set(["bhd", "jod", "kwd", "omr", "tnd"]);

/** Number of decimals Stripe uses for `currency` in API amounts. */
export const getCurrencyExponent = (currency: string): number => {
  const code = currency.toLowerCase();
  if (ZERO_DECIMAL_CURRENCIES.has(code)) return 0;
  if (THREE_DECIMAL_CURRENCIES.has(code)) return 3;
  return 2;
};

/** Converts a Stripe minor-unit amount to major units, e.g. 1050 USD -> 10.5, 1000 JPY -> 1000. */
export const toMajorUnits = (amount: number, currency: string): number => amount / 10 ** getCurrencyExponent(currency);

/** Converts major units to a Stripe minor-unit integer, e.g. 10.5 USD -> 1050. Rounds half away from zero. */
export const toMinorUnits = (major: number, currency: string): number => {
  const factor = 10 ** getCurrencyExponent(currency);
  return Math.sign(major) * Math.round(Math.abs(major) * factor);
};

export type FormatAmountOptions = {
  /** Show "+" for positive amounts, e.g. for balance transactions. Default false. */
  signDisplay?: boolean;
  /** Compact notation for widgets, e.g. "CHF 12.4K". Default false. */
  compact?: boolean;
  /** Locale for formatting. Defaults to the runtime's locale. */
  locale?: string;
};

/**
 * Formats a Stripe minor-unit amount for display, e.g. `formatAmount(123456, "usd")` -> "$1,234.56",
 * `formatAmount(1000, "jpy")` -> "¥1,000". Falls back to "1,234.56 XYZ" for codes `Intl` does not know.
 */
export const formatAmount = (amount: number, currency: string, options: FormatAmountOptions = {}): string => {
  const code = currency.toUpperCase();
  const exponent = getCurrencyExponent(currency);
  const value = toMajorUnits(amount, currency);
  const base: Intl.NumberFormatOptions = {
    minimumFractionDigits: options.compact ? 0 : exponent,
    maximumFractionDigits: options.compact ? 1 : exponent,
    signDisplay: options.signDisplay ? "exceptZero" : "auto",
    notation: options.compact ? "compact" : "standard",
  };
  try {
    return new Intl.NumberFormat(options.locale, { ...base, style: "currency", currency: code }).format(value);
  } catch {
    return `${new Intl.NumberFormat(options.locale, base).format(value)} ${code}`;
  }
};

/** Plain number string in major units for copying, e.g. 123456 USD -> "1234.56", 1000 JPY -> "1000". */
export const formatAmountPlain = (amount: number, currency: string): string =>
  toMajorUnits(amount, currency).toFixed(getCurrencyExponent(currency));
