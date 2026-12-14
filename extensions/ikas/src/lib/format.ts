import { Color } from "@raycast/api";
import type { Order, OrderAddress, Variant } from "./api";
import { PACKAGE_STATUSES, PAYMENT_STATUSES } from "./filters";
import { LOCALE } from "./locale";

/** Order states other than CREATED, which shows the package status instead. */
const ORDER_STATUSES: Record<string, string> = {
  CANCELLED: "Canceled",
  DRAFT: "Draft",
  PARTIALLY_CANCELLED: "Partially Canceled",
  PARTIALLY_REFUNDED: "Partially Refunded",
  REFUNDED: "Refunded",
  REFUND_REJECTED: "Refund Rejected",
  REFUND_REQUESTED: "Refund Requested",
  WAITING_UPSELL_ACTION: "Waiting for Upsell",
};

export function formatMoney(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat(LOCALE, {
      style: "currency",
      currency,
      // en-US writes lira as "TRY"; other currencies keep the symbol that tells them apart, such as CA$ and A$.
      currencyDisplay: currency === "TRY" ? "narrowSymbol" : "symbol",
    }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
}

export function formatRevenue(revenue: Record<string, number>): string {
  const entries = Object.entries(revenue);
  if (entries.length === 0) return formatMoney(0, "TRY");
  return entries.map(([currency, amount]) => formatMoney(amount, currency)).join(" + ");
}

export function formatDateTime(timestamp: number | null): string {
  if (!timestamp) return "-";
  return new Intl.DateTimeFormat(LOCALE, { dateStyle: "medium", timeStyle: "short" }).format(new Date(timestamp));
}

export function formatTime(timestamp: number | null): string {
  if (!timestamp) return "";
  return new Intl.DateTimeFormat(LOCALE, { timeStyle: "short" }).format(new Date(timestamp));
}

/** Turns an ikas enum such as READY_FOR_SHIPMENT into "Ready for shipment". */
export function humanize(value: string | null | undefined): string {
  if (!value) return "-";
  const text = value.toLowerCase().replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function packageStatusColor(status: string | null): Color {
  if (!status) return Color.SecondaryText;
  if (
    status.includes("CANCEL") ||
    status.includes("REFUND") ||
    status.includes("RETURN") ||
    status === "UNABLE_TO_DELIVER"
  ) {
    return Color.Red;
  }
  if (status === "DELIVERED") return Color.Green;
  if (status === "FULFILLED" || status === "PARTIALLY_DELIVERED") return Color.Blue;
  return Color.Orange;
}

export function orderStatusColor(order: Order): Color {
  if (order.status !== "CREATED") return Color.Red;
  return packageStatusColor(order.orderPackageStatus);
}

/** The status the merchant cares about most: shipping, unless the order itself was canceled or refunded. */
export function orderStatusText(order: Order): string {
  if (order.status !== "CREATED") return ORDER_STATUSES[order.status] ?? humanize(order.status);
  const status = order.orderPackageStatus as keyof typeof PACKAGE_STATUSES | null;
  return (status && PACKAGE_STATUSES[status]) || humanize(status);
}

export function paymentStatusText(status: string | null): string {
  return PAYMENT_STATUSES[status as keyof typeof PAYMENT_STATUSES] ?? humanize(status);
}

export function paymentStatusColor(status: string | null): Color {
  if (status === "PAID") return Color.Green;
  if (status === "FAILED" || status === "REFUNDED") return Color.Red;
  if (status === "OVER_PAID") return Color.Blue;
  return Color.Orange;
}

export function customerName(order: Order): string {
  const fromAddress = order.shippingAddress
    ? `${order.shippingAddress.firstName} ${order.shippingAddress.lastName}`.trim()
    : "";
  return order.customer?.fullName?.trim() || fromAddress || "Guest";
}

export function formatAddress(address: OrderAddress): string {
  const place = [address.district?.name, address.city?.name].filter(Boolean).join(" / ");
  return [
    `${address.firstName} ${address.lastName}`.trim(),
    address.addressLine1,
    address.addressLine2,
    [address.postalCode, place].filter(Boolean).join(" "),
    address.country?.name,
    address.phone,
  ]
    .filter((line) => line && line.trim())
    .join("\n");
}

export function activeTracking(order: Order) {
  return (order.orderPackages ?? [])
    .filter((pkg) => !pkg.deleted && pkg.trackingInfo?.trackingNumber)
    .map((pkg) => ({ ...pkg.trackingInfo!, packageNumber: pkg.orderPackageNumber }));
}

export function variantLabel(variant: Variant): string {
  const values = (variant.variantValues ?? []).map((value) => value.variantValueName).filter(Boolean);
  return values.length ? values.join(" / ") : "Default";
}

/** The price shoppers see: the base price list, discounted if a discount is set. */
export function variantPrice(variant: Variant): { price: number; original?: number; currency: string } | null {
  const base = variant.prices.find((price) => !price.priceListId) ?? variant.prices[0];
  if (!base) return null;
  const currency = base.currencyCode ?? "TRY";
  if (base.discountPrice != null && base.discountPrice < base.sellPrice) {
    return { price: base.discountPrice, original: base.sellPrice, currency };
  }
  return { price: base.sellPrice, currency };
}

export function variantStock(variant: Variant): number {
  return (variant.stocks ?? []).filter((stock) => !stock.deleted).reduce((sum, stock) => sum + stock.stockCount, 0);
}

export function imageUrl(
  merchantId: string | undefined,
  imageId: string | null | undefined,
  size = 180,
): string | undefined {
  if (!merchantId || !imageId) return undefined;
  return `https://cdn.myikas.com/images/${merchantId}/${imageId}/${size}/image.webp`;
}

export function mainImageId(variants: Variant[]): string | undefined {
  for (const variant of variants) {
    const images = [...(variant.images ?? [])].sort((a, b) => Number(b.isMain) - Number(a.isMain) || a.order - b.order);
    if (images[0]?.imageId) return images[0].imageId;
  }
  return undefined;
}

/** Escapes text that goes into Markdown, so a product name like "T-Shirt *New*" renders as typed. */
export function md(text: string): string {
  // Parentheses stay as they are: Raycast reads "\\(" as the start of a math formula, so an
  // escaped "(M)" rendered as an italic M. Without a "]" before them they cannot form a link.
  return text.replace(/([\\`*_{}[\]#+!|<>])/g, "\\$1");
}

export function adminUrl(storeName: string | null | undefined): string | undefined {
  return storeName ? `https://${storeName}.myikas.com/admin` : undefined;
}

/** The orders list in ikas admin. Its filters live only in page state, so they cannot be linked to. */
export function adminOrdersUrl(storeName: string | null | undefined): string | undefined {
  const admin = adminUrl(storeName);
  return admin ? `${admin}/order` : undefined;
}
