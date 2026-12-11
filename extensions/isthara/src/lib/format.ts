import { getPreferenceValues } from "@raycast/api";
import { MenuItem } from "./types";

// livecdn.isthara.com serves almost every dish photo (1,289 of 1,392 at IIT Hyderabad, checked 2026-12-05).
const IMAGE_HOSTS = new Set([
  "livecdn.isthara.com",
  "isthara-prod-mig.s3.ap-south-1.amazonaws.com",
  "istharaprod.blob.core.windows.net",
]);
const INR = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const COUNT = new Intl.NumberFormat("en-IN");
const DAYS = ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"];

export function rupees(n: number | null | undefined): string {
  const v = typeof n === "number" && Number.isFinite(n) ? n : 0;
  // "₹1,250.00" and "₹82.95": Indian digit grouping, always two decimals so prices line up.
  return INR.format(v);
}

/** What the customer pays for one unit, including tax. */
export function itemPrice(i: MenuItem): number {
  if (typeof i.sellingPrice === "number" && i.sellingPrice > 0) return i.sellingPrice;
  return Math.round(((i.markUpPrice ?? i.price) + (i.markUpTaxValue ?? i.taxValue ?? 0)) * 100) / 100;
}

export function clean(s: string | null | undefined): string {
  return (s ?? "").replace(/\s+/g, " ").trim();
}

export function titleCase(s: string | null | undefined): string {
  return clean(s).replace(/\b\w/g, (c) => c.toUpperCase());
}

export function isVeg(i: { itemType?: string; veg?: boolean | null }): boolean {
  return i.itemType ? i.itemType === "VEG" : i.veg === true;
}

export type Availability = { orderable: boolean; label?: string };

export function vegLabel(i: { itemType?: string; veg?: boolean | null }): string {
  return isVeg(i) ? "Veg" : "Non-Veg";
}

/** `closed` is set when the dish's restaurant isn't taking orders right now. */
export function availability(i: MenuItem, closed = false): Availability {
  if (closed) return { orderable: false, label: "Closed" };
  if (i.active === false) return { orderable: false, label: "Unavailable" };
  if (i.itemStatus && i.itemStatus !== "IN_STOCK" && i.itemStatus !== "VENDOR_AVAILABLE")
    return { orderable: false, label: "Out of stock" };
  const days = i.availableOn ?? [];
  if (days.length > 0 && !days.includes(DAYS[new Date().getDay()])) return { orderable: false, label: "Not today" };
  return { orderable: true };
}

/** Rating pulled toward 3.5 when there are few reviews, so a 5.0 from one review doesn't outrank a 3.8 from 500. */
export function rankScore(i: { rating?: number | null; reviewCount?: number | null }): number {
  const n = i.reviewCount ?? 0;
  const r = i.rating ?? 0;
  return (r * n + 3.5 * 10) / (n + 10);
}

/** "4.2 · 195 reviews", or nothing when the dish has no reviews. */
export function ratingText(rating?: number | null, count?: number | null): string | undefined {
  if (!count || !rating) return undefined;
  return `${rating.toFixed(1)} · ${COUNT.format(count)} ${count === 1 ? "review" : "reviews"}`;
}

/** Only HTTPS images from Isthara's own storage, and only if the preference allows them. */
export function safeImage(url: string | null | undefined): string | undefined {
  if (!url || !getPreferenceValues<Preferences>().showImages) return undefined;
  try {
    const u = new URL(url);
    return u.protocol === "https:" && IMAGE_HOSTS.has(u.hostname) ? u.toString() : undefined;
  } catch {
    return undefined;
  }
}

export function mealTags(i: MenuItem): string {
  return (i.mealCategory ?? []).map((m) => titleCase(m.toLowerCase())).join(", ");
}

/** "1 item", "3 items". */
export function plural(n: number, word: string): string {
  return `${COUNT.format(n)} ${word}${n === 1 ? "" : "s"}`;
}

/** "Made to order" dishes are cooked after you order; the rest are ready at the counter. */
export function readyToServe(i: MenuItem): boolean {
  return i.itemServingType === "READY_TO_SERVE";
}

/** A restaurant's main kinds of food, from its menu: "Burger, Shake, Sandwich". */
export function topCategories(items: MenuItem[], max = 3): string {
  const count = new Map<string, number>();
  for (const i of items) {
    const c = titleCase(i.itemCategory);
    if (c) count.set(c, (count.get(c) ?? 0) + 1);
  }
  return [...count.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, max)
    .map(([c]) => c)
    .join(", ");
}
