import { Color } from "@raycast/api";

import type { Sale } from "./api";

/** "12.50" / 12.5 → number, null for blanks and junk. */
export function toNumber(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * A typed amount → cents, or null when it isn't one. Accepts "24.99", "$24.99" and "1,250.50". A comma is only a
 * thousands separator (groups of three digits), so "24,99" is refused instead of being read as 2,499, and so are a
 * third decimal place ("0.001") and zero.
 */
export function parseAmountCents(value: string | null | undefined): number | null {
  const text = (value ?? "").trim().replace(/^\$\s*/, "");
  if (!/^(\d+|\d{1,3}(,\d{3})+)?(\.\d{1,2})?$/.test(text)) return null;
  const [whole, fraction = ""] = text.replace(/,/g, "").split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
}

/** Backslash-escapes Markdown syntax so text someone else wrote renders literally (no images, links or HTML). */
export function escapeMarkdown(text: string): string {
  return text.replace(/[\\`*_{}[\]<>()#+.!|~-]/g, "\\$&");
}

export function formatMoney(amount: number | null | undefined, currency?: string | null): string {
  if (amount === null || amount === undefined) return "—";
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: currency || "USD" }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency ?? ""}`.trim();
  }
}

export function formatCents(cents: number | null | undefined, currency?: string | null): string {
  return cents === null || cents === undefined ? "—" : formatMoney(cents / 100, currency);
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

/** "like_new" → "Like New". */
export function titleCase(value: string | null | undefined): string {
  if (!value) return "";
  return value
    .replace(/[_-]+/g, " ")
    .split(" ")
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(" ");
}

export function statusColor(status: string | null | undefined): Color {
  switch (status) {
    case "active":
    case "accepted":
      return Color.Green;
    case "sold":
      return Color.Blue;
    case "draft":
    case "pending":
      return Color.Yellow;
    case "failed":
    case "declined":
      return Color.Red;
    default:
      return Color.SecondaryText;
  }
}

/** Net profit of one sale: sale price − marketplace fee − seller-paid shipping − cost of goods (Crossly's own formula). */
export function saleNet(sale: Sale): number {
  const price = toNumber(sale.salePrice) ?? 0;
  const fee = toNumber(sale.platformFee) ?? 0;
  const ship = toNumber(sale.shippingCost) ?? 0;
  const cogs = toNumber(sale.costOfGoods) ?? 0;
  return price - fee - ship - cogs;
}

export interface SaleTotals {
  currency: string;
  count: number;
  revenue: number;
  fees: number;
  net: number;
}

/** Totals per currency (never summed across currencies). Cancelled sales earn nothing and are left out. */
export function totalsByCurrency(sales: Sale[]): SaleTotals[] {
  const map = new Map<string, SaleTotals>();
  for (const sale of sales) {
    if (sale.cancelledAt) continue;
    const currency = sale.currency || "USD";
    const t = map.get(currency) ?? { currency, count: 0, revenue: 0, fees: 0, net: 0 };
    t.count += 1;
    t.revenue += toNumber(sale.salePrice) ?? 0;
    t.fees += toNumber(sale.platformFee) ?? 0;
    t.net += saleNet(sale);
    map.set(currency, t);
  }
  return [...map.values()].sort((a, b) => b.count - a.count);
}
