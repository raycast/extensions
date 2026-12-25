import type { UsageLimitData } from "../types/usage-types";

/**
 * One rate limit window, in the shape every surface renders.
 *
 * A non-null `period` means the row is scoped to a single model and carries the API's `group`
 * for that window. The account-wide totals leave it null, because their `label` already names
 * the window they cover.
 */
type LimitRow = {
  key: string;
  label: string;
  period: string | null;
  utilization: number;
  /** The account totals arrive as floats, `limits[].percent` as an integer already rounded. */
  decimals: number;
  resets_at: string | null;
  /** Window length, where it is known well enough to project usage across it. */
  windowHours: number | null;
  /** Human-readable amount for rows that track spend rather than a rate limit window, e.g. "$300.72 of $1,500.00". */
  detail?: string;
  /** Short spent amount for the inside of a gauge ring, e.g. "$346". Only on rows that track spend. */
  valueLabel?: string;
  /** Short amount still available inside the cap, e.g. "$1.2K". Only on rows that track spend. */
  remainingLabel?: string;
  /** The cap that `valueLabel` counts towards, e.g. "$1,500.00". Only on rows that track spend. */
  limitLabel?: string;
};

const getScopedRows = (data: UsageLimitData): LimitRow[] => {
  const fromLimits = (data.limits ?? []).flatMap((entry): LimitRow[] => {
    const label = entry.scope?.model?.display_name;
    if (typeof label !== "string" || label.length === 0) return [];

    return [
      {
        key: `${entry.group}:${label}`,
        label,
        period: entry.group,
        utilization: entry.percent,
        decimals: 0,
        resets_at: entry.resets_at,
        windowHours: null,
      },
    ];
  });

  const seen = new Set(fromLimits.map((row) => row.key));

  const fromFlatFields = [
    { label: "Sonnet", window: data.seven_day_sonnet },
    { label: "Opus", window: data.seven_day_opus },
  ].flatMap(({ label, window }) => {
    const key = `weekly:${label}`;

    return window && !seen.has(key)
      ? [
          {
            key,
            label,
            period: "weekly",
            utilization: window.utilization,
            decimals: 1,
            resets_at: window.resets_at,
            windowHours: null,
          },
        ]
      : [];
  });

  return [...fromLimits, ...fromFlatFields];
};

const DEFAULT_DECIMAL_PLACES = 2;
const MAX_DECIMAL_PLACES = 20;

/**
 * Keep the API's `decimal_places` inside what `Intl.NumberFormat` and `toFixed` accept. A negative,
 * fractional or oversized value would otherwise throw a RangeError while rendering.
 */
const toDecimalPlaces = (value: number | null | undefined): number =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.min(MAX_DECIMAL_PLACES, Math.max(0, Math.trunc(value)))
    : DEFAULT_DECIMAL_PLACES;

/**
 * The share of a limit still available, for displays that show what is left rather than what is
 * used. Spend can pass its cap, so utilization above 100 reads as 0% left, never a negative one.
 */
export const getRemainingPercent = (utilization: number): number => Math.max(0, 100 - utilization);

const formatMinorUnits = (minorUnits: number, currency: string, decimalPlaces: number): string => {
  const amount = minorUnits / 10 ** decimalPlaces;
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      minimumFractionDigits: decimalPlaces,
      maximumFractionDigits: decimalPlaces,
    }).format(amount);
  } catch {
    return `${amount.toFixed(decimalPlaces)} ${currency}`;
  }
};

/** Whole-currency amount short enough to sit inside a gauge ring, such as "$346" or "$1.2K". */
const formatCompactMinorUnits = (minorUnits: number, currency: string, decimalPlaces: number): string => {
  const amount = minorUnits / 10 ** decimalPlaces;
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      notation: amount >= 1000 ? "compact" : "standard",
      minimumFractionDigits: 0,
      maximumFractionDigits: amount >= 1000 ? 1 : 0,
    }).format(amount);
  } catch {
    return `${Math.round(amount)} ${currency}`;
  }
};

/**
 * Monthly usage-credit spend, for accounts billed on credits (for example Enterprise).
 *
 * Those accounts report no `five_hour` / `seven_day` window and an empty `limits` array, so the
 * only limit they have is the monthly credit cap in `extra_usage`. The API sends the amounts in
 * minor units (`used_credits: 30072` with `decimal_places: 2` is 300.72). The row has no reset
 * time, because the API does not report one.
 */
const getCreditRow = (data: UsageLimitData): LimitRow | null => {
  const extra = data.extra_usage;
  if (!extra?.is_enabled || extra.monthly_limit === null || extra.monthly_limit <= 0) return null;

  const currency = extra.currency ?? "USD";
  const decimalPlaces = toDecimalPlaces(extra.decimal_places);
  const row = {
    key: "extra_usage",
    label: "Usage Credits",
    period: "monthly",
    decimals: 1,
    resets_at: null,
    windowHours: null,
    limitLabel: formatMinorUnits(extra.monthly_limit, currency, decimalPlaces),
  };

  // Without a spend figure there is no amount to show. Show the API's percentage if it sent one
  // and no dollar amounts, rather than presenting an unknown spend as $0.00.
  if (extra.used_credits === null) {
    if (extra.utilization === null || extra.utilization === undefined) return null;
    return { ...row, utilization: Math.round(extra.utilization * 10) / 10 };
  }

  const used = extra.used_credits;
  return {
    ...row,
    utilization: Math.round((extra.utilization ?? (used / extra.monthly_limit) * 100) * 10) / 10,
    detail: `${formatMinorUnits(used, currency, decimalPlaces)} of ${row.limitLabel}`,
    valueLabel: formatCompactMinorUnits(used, currency, decimalPlaces),
    remainingLabel: formatCompactMinorUnits(Math.max(0, extra.monthly_limit - used), currency, decimalPlaces),
  };
};

/**
 * Derive every limit row to render, account totals first and per-model windows after.
 *
 * The totals read the flat `five_hour` / `seven_day` fields rather than their `limits[]`
 * counterparts. Both describe the same windows, but the flat fields carry a fractional
 * utilization where `limits[].percent` is already rounded to an integer.
 *
 * Per-model windows come from `limits[]`, plus the flat `seven_day_sonnet` / `seven_day_opus`
 * fields for any weekly window `limits[]` does not already carry. An account served both shapes
 * at once keeps every window it reports and renders none of them twice. A total the plan does
 * not have, such as the 5-hour window on plans without one, yields no row.
 *
 * An account with no window at all, such as a credit-billed Enterprise plan, falls back to a single
 * monthly usage-credits row so it still has something to show.
 */
export const getLimitRows = (data: UsageLimitData | null | undefined): LimitRow[] => {
  if (!data) return [];

  const totals = [
    { key: "five_hour", label: "5-Hour", window: data.five_hour, windowHours: 5 },
    { key: "seven_day", label: "7-Day", window: data.seven_day, windowHours: 7 * 24 },
  ].flatMap(({ key, label, window, windowHours }): LimitRow[] =>
    window
      ? [
          {
            key,
            label,
            period: null,
            utilization: window.utilization,
            decimals: 1,
            resets_at: window.resets_at,
            windowHours,
          },
        ]
      : [],
  );

  const rows = [...totals, ...getScopedRows(data)];
  if (rows.length > 0) return rows;

  const creditRow = getCreditRow(data);
  return creditRow ? [creditRow] : [];
};
