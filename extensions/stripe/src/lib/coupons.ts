/**
 * Strict parsers for coupon form input. Nothing is rounded or coerced: "1e3", "0x10" and "12.345" are errors,
 * not numbers. No Raycast imports: unit tested in coupons.test.ts.
 */

export type ParseResult<T> = { ok: true; value: T } | { ok: false; error: string };

/** Percent off: greater than 0, at most 100, up to two decimals (Stripe's limit). */
export const parsePercentOff = (input: string | undefined): ParseResult<number> => {
  const trimmed = (input ?? "").trim();
  if (!trimmed) return { ok: false, error: "Enter a percentage" };
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) {
    return { ok: false, error: "Enter a number with up to 2 decimals, e.g. 25 or 12.5" };
  }
  const value = Number(trimmed);
  if (value <= 0 || value > 100) return { ok: false, error: "Enter a percentage above 0 and at most 100" };
  return { ok: true, value };
};

const parsePositiveInteger = (trimmed: string, label: string): ParseResult<number> => {
  if (!/^\d+$/.test(trimmed)) return { ok: false, error: `${label} must be a whole number` };
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value)) return { ok: false, error: `${label} is too large` };
  if (value < 1) return { ok: false, error: `${label} must be at least 1` };
  return { ok: true, value };
};

/** Optional max redemptions: undefined when left empty, else a whole number of at least 1. */
export const parseMaxRedemptions = (input: string | undefined): ParseResult<number | undefined> => {
  const trimmed = (input ?? "").trim();
  if (!trimmed) return { ok: true, value: undefined };
  return parsePositiveInteger(trimmed, "Max redemptions");
};

/** Months a "repeating" coupon applies: required, a whole number of at least 1. */
export const parseDurationInMonths = (input: string | undefined): ParseResult<number> => {
  const trimmed = (input ?? "").trim();
  if (!trimmed) return { ok: false, error: "Enter the number of months the coupon applies" };
  return parsePositiveInteger(trimmed, "Duration in months");
};

/** Three-letter ISO currency code, lowercased for the API. */
export const parseCurrencyCode = (input: string | undefined): ParseResult<string> => {
  const code = (input ?? "").trim().toLowerCase();
  if (!/^[a-z]{3}$/.test(code)) return { ok: false, error: "Enter a 3-letter currency code, e.g. USD" };
  return { ok: true, value: code };
};
