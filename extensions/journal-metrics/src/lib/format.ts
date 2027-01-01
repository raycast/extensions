export const DASH = "—";

const INTEGER_FORMATTER = new Intl.NumberFormat("en-US");
const DECIMAL_FORMATTER = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const USD_FORMATTER = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});
const CLOCK_FORMATTER = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
});

let regionNames: Intl.DisplayNames | null = null;

export function formatInteger(value: number | null | undefined): string {
  return typeof value === "number" && Number.isFinite(value) ? INTEGER_FORMATTER.format(value) : DASH;
}

export function formatDecimal(value: number | null | undefined): string {
  return typeof value === "number" && Number.isFinite(value) ? DECIMAL_FORMATTER.format(value) : DASH;
}

export function formatPercent(fraction: number | null | undefined): string {
  if (typeof fraction !== "number" || !Number.isFinite(fraction)) return DASH;
  return `${DECIMAL_FORMATTER.format(fraction * 100)}%`;
}

export function formatUsd(value: number | null | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return DASH;
  return USD_FORMATTER.format(value);
}

export function formatCurrency(price: number | null | undefined, currency: string | null | undefined): string {
  if (typeof price !== "number" || !Number.isFinite(price)) return DASH;
  if (!currency || !/^[A-Za-z]{3}$/.test(currency))
    return `${INTEGER_FORMATTER.format(price)} ${currency ?? ""}`.trim();
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency.toUpperCase(),
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    }).format(price);
  } catch {
    return `${INTEGER_FORMATTER.format(price)} ${currency.toUpperCase()}`;
  }
}

export function formatYesNo(value: boolean | null | undefined): string {
  if (value === null || value === undefined) return DASH;
  return value ? "Yes" : "No";
}

export function formatYesNoSince(value: boolean | null | undefined, sinceYear: number | null | undefined): string {
  if (value === null || value === undefined) return DASH;
  if (!value) return "No";
  return typeof sinceYear === "number" ? `Yes (since ${sinceYear})` : "Yes";
}

export function formatDuration(totalSeconds: number): string {
  const seconds = Math.max(0, Math.round(totalSeconds));
  if (seconds < 60) return `${seconds} second${seconds === 1 ? "" : "s"}`;

  const totalMinutes = Math.ceil(seconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const parts: string[] = [];
  if (hours > 0) parts.push(`${hours} hour${hours === 1 ? "" : "s"}`);
  if (minutes > 0) parts.push(`${minutes} minute${minutes === 1 ? "" : "s"}`);
  return parts.join(" ");
}

export function formatClockTime(timestampMs: number): string {
  return CLOCK_FORMATTER.format(new Date(timestampMs));
}

export function formatCountry(code: string | null | undefined): string {
  if (!code) return DASH;
  const upper = code.toUpperCase();
  try {
    regionNames ??= new Intl.DisplayNames("en", { type: "region" });
    const name = regionNames.of(upper);
    if (name && name !== upper) return `${name} (${upper})`;
  } catch {
    // Fall back to the raw country code when the runtime cannot resolve it.
  }
  return upper;
}

const SOURCE_TYPE_LABELS: Record<string, string> = {
  journal: "Journal",
  conference: "Conference",
  repository: "Repository",
  "book series": "Book Series",
  "ebook platform": "Ebook Platform",
  metadata: "Metadata",
  other: "Other",
};

export function formatSourceType(type: string | null | undefined): string {
  if (!type) return DASH;
  const label = SOURCE_TYPE_LABELS[type.toLowerCase()];
  if (label) return label;
  return type.replace(/\b\w/g, (character) => character.toUpperCase());
}

export function toHttpUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function formatWebsiteForDisplay(value: string): string {
  const valid = toHttpUrl(value);
  if (!valid) return value;
  const parsed = new URL(valid);
  const host = parsed.hostname.replace(/^www\./, "");
  const path = parsed.pathname === "/" ? "" : parsed.pathname.replace(/\/$/, "");
  const display = `${host}${path}`;
  return display.length > 44 ? `${display.slice(0, 43)}…` : display;
}

/** Joins taxonomy names from broadest to narrowest, dropping adjacent duplicates. */
export function joinTaxonomy(...parts: Array<string | null | undefined>): string {
  const names: string[] = [];
  for (const part of parts) {
    const trimmed = part?.trim();
    if (trimmed && names[names.length - 1] !== trimmed) names.push(trimmed);
  }
  return names.join(" › ");
}
