import { Coupon } from "./types";

const MULTI_PART_TLDS = new Set([
  "co.uk",
  "org.uk",
  "com.au",
  "com.br",
  "com.mx",
  "co.jp",
  "co.nz",
  "co.za",
  "co.in",
  "com.tr",
  "com.sg",
  "com.hk",
  "com.tw",
  "com.ar",
  "com.co",
  "co.kr",
  "com.my",
  "com.ph",
  "com.id",
  "co.at",
  "com.pl",
  "com.ua",
]);

const IGNORED_HOSTS = new Set(["localhost", "127.0.0.1", "0.0.0.0", "::1"]);

/**
 * Normalizes any input (URL, hostname, domain) to its registrable domain.
 * Returns null for invalid or local/private hosts.
 */
export function normalizeDomain(input: string): string | null {
  let raw = input.trim().toLowerCase();
  if (!raw) return null;

  const urlMatch = raw.match(/https?:\/\/[^\s"'<>]+/i);
  if (urlMatch) {
    raw = urlMatch[0];
  }

  let host = raw;
  if (/^https?:\/\//i.test(raw)) {
    try {
      const u = new URL(raw);
      if (u.port) return null;
      host = u.hostname.toLowerCase();
    } catch {
      return null;
    }
  } else {
    host = raw.split(/[/?#]/)[0].trim();
    if (host.includes(":")) return null;
  }

  host = host.replace(/^www\d*\./, "").replace(/\.$/, "");
  if (!host || host.length > 190 || IGNORED_HOSTS.has(host)) return null;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return null;
  if (!/^([a-z0-9-]+\.)+[a-z]{2,}$/.test(host)) return null;

  const parts = host.split(".");
  if (parts.length > 2) {
    const last2 = parts.slice(-2).join(".");
    host = MULTI_PART_TLDS.has(last2) ? parts.slice(-3).join(".") : last2;
  }
  return host;
}

export function looksLikeDomain(input: string): boolean {
  return normalizeDomain(input) !== null;
}

export function getFaviconUrl(domain: string, size = 64): string {
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=${size}`;
}

export function getPricescoutWebUrl(domain: string): string {
  return `https://pricescout.edan.io/?coupon=${encodeURIComponent(domain)}`;
}

export interface FormattedDiscount {
  label: string;
  shortLabel: string;
  isHighlight: boolean;
}

export function formatDiscount(coupon: Coupon, locale = "en"): FormattedDiscount {
  const loc = locale === "de" ? "de-DE" : locale;
  switch (coupon.discountType) {
    case "percent":
      if (coupon.discountValue != null) {
        const val = Number(coupon.discountValue).toLocaleString(loc, { maximumFractionDigits: 1 });
        return { label: `${val}% Off`, shortLabel: `${val}%`, isHighlight: true };
      }
      return { label: "Percentage Off", shortLabel: "% Off", isHighlight: true };
    case "amount":
      if (coupon.discountValue != null) {
        const v = Number(coupon.discountValue);
        const digits = Number.isInteger(v) ? 0 : 2;
        let formatted: string;
        try {
          formatted = v.toLocaleString(loc, {
            style: "currency",
            currency: coupon.currency || "USD",
            minimumFractionDigits: digits,
            maximumFractionDigits: digits,
          });
        } catch {
          formatted = `${v} ${coupon.currency || "$"}`;
        }
        return { label: `${formatted} Off`, shortLabel: formatted, isHighlight: true };
      }
      return { label: "Discount", shortLabel: "Off", isHighlight: true };
    case "shipping":
      return { label: "Free Shipping", shortLabel: "Free Ship", isHighlight: false };
    case "gift":
      return { label: "Free Gift", shortLabel: "Gift", isHighlight: false };
    default:
      return { label: "Coupon Code", shortLabel: "Code", isHighlight: false };
  }
}

export function formatRelativeTime(timestampMs: number, locale = "en"): string {
  const diffMs = Date.now() - timestampMs;
  const days = Math.round(diffMs / 86_400_000);
  try {
    const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
    if (days <= 0) return rtf.format(0, "day");
    if (days < 30) return rtf.format(-days, "day");
    if (days < 365) return rtf.format(-Math.round(days / 30), "month");
    return rtf.format(-Math.round(days / 365), "year");
  } catch {
    if (days <= 0) return "today";
    if (days === 1) return "yesterday";
    return `${days} days ago`;
  }
}

export function formatDate(timestampMs: number, locale = "en"): string {
  try {
    return new Date(timestampMs).toLocaleDateString(locale, {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  } catch {
    return new Date(timestampMs).toISOString().slice(0, 10);
  }
}

export function formatRestriction(restriction: Coupon["restriction"]): string | null {
  switch (restriction) {
    case "sitewide":
      return "Valid sitewide";
    case "min_order":
      return "Minimum order required";
    case "weak":
      return "Selected items only";
    case "strong":
      return "Restricted validity";
    default:
      return null;
  }
}

const CONDITION_LABELS: Record<string, string> = {
  new_customer: "New customers only",
  app_only: "App only",
  min_order: "Minimum order",
  selected_items: "Selected items",
  newsletter: "Newsletter signup",
  student: "Students only",
  member: "Members only",
};

export function formatConditions(conditions: string | null): string | null {
  if (!conditions) return null;
  return conditions
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean)
    .map((k) => CONDITION_LABELS[k] || k)
    .join(", ");
}

/**
 * User-facing source label – never exposes internal partner names.
 */
export function formatSourceLabel(sources: string[]): string {
  if (sources.includes("community") || sources.includes("tested")) {
    return "Pricescout Community";
  }
  if (sources.length > 1) {
    return `Confirmed by ${sources.length} sources`;
  }
  return "Pricescout";
}
