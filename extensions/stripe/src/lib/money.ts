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
  /** Leave out a zero fraction, e.g. "CHF 49" for 4900 CHF but "CHF 49.90" for 4990. Default false. */
  trimZeroFraction?: boolean;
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
    minimumFractionDigits: options.compact || (options.trimZeroFraction && Number.isInteger(value)) ? 0 : exponent,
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

export type MajorAmountParseResult = { ok: true; amount: number } | { ok: false; error: string };

const PLAIN_AMOUNT = /^\d+(\.\d+)?$/;
const GROUPED_AMOUNT = /^\d{1,3}(,\d{3})+(\.\d+)?$/;

/**
 * Strictly parses an amount typed in major units ("12.50" USD, "1,000" JPY, "1.234" KWD) into a positive
 * minor-unit integer. Accepts digits, "," only as thousands grouping and "." as the decimal separator, with at
 * most as many decimals as the currency has. Never rounds: "10.005" USD and "10.5" JPY are errors, as are
 * "12,50", "1e3" and "0x10". Converts by string arithmetic, so no floating-point error.
 */
export const parseMajorAmount = (input: string, currency: string): MajorAmountParseResult => {
  const trimmed = input.trim();
  if (!trimmed) return { ok: false, error: "Enter an amount" };
  if (trimmed.includes(",") && !GROUPED_AMOUNT.test(trimmed)) {
    return { ok: false, error: 'Use "." for decimals and "," only between thousands, e.g. 1,250.00' };
  }
  const plain = trimmed.replace(/,/g, "");
  if (!PLAIN_AMOUNT.test(plain)) return { ok: false, error: "Enter a positive number, e.g. 12.50" };

  const exponent = getCurrencyExponent(currency);
  const [whole, fraction = ""] = plain.split(".");
  if (fraction.length > exponent) {
    return {
      ok: false,
      error: exponent === 0 ? `${currency.toUpperCase()} has no decimals` : `Use at most ${exponent} decimals`,
    };
  }

  const amount = Number(`${whole}${fraction.padEnd(exponent, "0")}`);
  if (!Number.isSafeInteger(amount)) return { ok: false, error: "Amount is too large" };
  if (amount <= 0) return { ok: false, error: "Amount must be greater than zero" };
  return { ok: true, amount };
};
