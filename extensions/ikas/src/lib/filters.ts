/** Order filters, matching the ones in the ikas admin order list, with its Turkish labels. */

import { LOCALE } from "./locale";

export const PACKAGE_STATUSES = {
  UNFULFILLED: "Oluşturuldu",
  WAITING_FOR_PACKAGING: "Paketlenmeyi Bekliyor",
  READY_FOR_SHIPMENT: "Kargoya Hazır",
  PARTIALLY_READY_FOR_SHIPMENT: "Kısmi Kargoya Hazır",
  FULFILLED: "Gönderildi",
  PARTIALLY_FULFILLED: "Kısmi Gönderildi",
  READY_FOR_PICK_UP: "Teslimata Hazır",
  DELIVERED: "Teslim Edildi",
  PARTIALLY_DELIVERED: "Kısmi Teslim Edildi",
  UNABLE_TO_DELIVER: "Teslim Edilemedi",
  PLANNED: "Planlandı",
  CANCELLED: "İptal Edildi",
  PARTIALLY_CANCELLED: "Kısmi İptal Edildi",
  CANCEL_REQUESTED: "İptal Talep Edildi",
  CANCEL_REJECTED: "İptal Talebi Reddedildi",
  REFUND_REQUESTED: "İade Talep Edildi",
  REFUND_REQUEST_ACCEPTED: "İade Talebi Onaylandı",
  REFUND_REJECTED: "İade Talebi Reddedildi",
  RETURN_PARCEL_WAITING: "Müşteriden İade Kargo Teslimi Bekleniyor",
  RETURN_IN_TRANSIT: "İade Kargosu Gönderildi",
  RETURN_DELIVERED: "İade Kargosu Teslim Alındı",
  RETURN_REJECTED: "İade Reddedildi",
  REFUNDED: "İade Edildi",
  PARTIALLY_REFUNDED: "Kısmi İade Edildi",
} as const satisfies Record<string, string>;

/** Statuses grouped the way the ikas admin lists them. */
export const PACKAGE_STATUS_GROUPS: { title: string; statuses: (keyof typeof PACKAGE_STATUSES)[] }[] = [
  {
    title: "Kargo",
    statuses: [
      "UNFULFILLED",
      "WAITING_FOR_PACKAGING",
      "READY_FOR_SHIPMENT",
      "PARTIALLY_READY_FOR_SHIPMENT",
      "FULFILLED",
      "PARTIALLY_FULFILLED",
      "READY_FOR_PICK_UP",
      "DELIVERED",
      "PARTIALLY_DELIVERED",
      "UNABLE_TO_DELIVER",
    ],
  },
  {
    title: "İptal",
    statuses: ["CANCELLED", "PARTIALLY_CANCELLED", "CANCEL_REQUESTED", "CANCEL_REJECTED"],
  },
  {
    title: "İade",
    statuses: [
      "REFUND_REQUESTED",
      "REFUND_REQUEST_ACCEPTED",
      "REFUND_REJECTED",
      "RETURN_PARCEL_WAITING",
      "RETURN_IN_TRANSIT",
      "RETURN_DELIVERED",
      "RETURN_REJECTED",
      "REFUNDED",
      "PARTIALLY_REFUNDED",
    ],
  },
];

/** Orders that still have to leave the warehouse. Also used for the menu bar count. */
export const WAITING_FOR_SHIPMENT = [
  "UNFULFILLED",
  "WAITING_FOR_PACKAGING",
  "READY_FOR_SHIPMENT",
  "PARTIALLY_FULFILLED",
  "PARTIALLY_READY_FOR_SHIPMENT",
];

/** Cancel and return requests that wait for the merchant's answer. */
export const OPEN_REQUESTS = ["CANCEL_REQUESTED", "REFUND_REQUESTED"];

export const PAYMENT_STATUSES = {
  PAID: "Ödeme Alındı",
  WAITING: "Ödeme Bekleniyor",
  PARTIALLY_PAID: "Kısmi Ödendi",
  FAILED: "Ödeme Başarısız",
  REFUNDED: "Ödeme İade Edildi",
  OVER_PAID: "Fazla Ödeme Alındı",
} as const satisfies Record<string, string>;

export const DATE_PRESETS = {
  today: "Bugün",
  yesterday: "Dün",
  thisWeek: "Bu Hafta",
  lastWeek: "Geçen Hafta",
  thisMonth: "Bu Ay",
  lastMonth: "Geçen Ay",
  last7Days: "Son 7 Gün",
  last30Days: "Son 30 Gün",
  last3Months: "Son 3 Ay",
  thisYear: "Bu Yıl",
} as const;

export type DatePreset = keyof typeof DATE_PRESETS;

/** "waiting" and "requests" are groups of statuses; anything else is one ikas package status. */
export type PackageFilter = "waiting" | "requests" | keyof typeof PACKAGE_STATUSES;

export interface DateRange {
  from: number;
  /** Exclusive end. */
  to: number;
}

export interface OrderFilters {
  packageStatus?: PackageFilter;
  paymentStatus?: keyof typeof PAYMENT_STATUSES;
  date?: DatePreset | DateRange;
  tag?: { id: string; name: string };
  salesChannel?: { id: string; name: string };
  customer?: { id: string; name: string };
}

/** What other commands may pass in launchContext to open Search Orders with filters set. */
export interface OrdersLaunchContext {
  packageStatus?: PackageFilter;
  date?: DatePreset;
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

/** Weeks start on Monday, as in the ikas admin. */
function startOfWeek(date: Date): Date {
  const day = (date.getDay() + 6) % 7;
  return addDays(startOfDay(date), -day);
}

export function dateRange(date: DatePreset | DateRange, now = new Date()): DateRange {
  if (typeof date !== "string") return date;
  const today = startOfDay(now);
  const tomorrow = addDays(today, 1).getTime();
  switch (date) {
    case "today":
      return { from: today.getTime(), to: tomorrow };
    case "yesterday":
      return { from: addDays(today, -1).getTime(), to: today.getTime() };
    case "thisWeek":
      return { from: startOfWeek(now).getTime(), to: tomorrow };
    case "lastWeek": {
      const thisWeek = startOfWeek(now);
      return { from: addDays(thisWeek, -7).getTime(), to: thisWeek.getTime() };
    }
    case "thisMonth":
      return { from: new Date(now.getFullYear(), now.getMonth(), 1).getTime(), to: tomorrow };
    case "lastMonth":
      return {
        from: new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime(),
        to: new Date(now.getFullYear(), now.getMonth(), 1).getTime(),
      };
    case "last7Days":
      return { from: addDays(today, -6).getTime(), to: tomorrow };
    case "last30Days":
      return { from: addDays(today, -29).getTime(), to: tomorrow };
    case "last3Months":
      return { from: new Date(now.getFullYear(), now.getMonth() - 3, now.getDate()).getTime(), to: tomorrow };
    case "thisYear":
      return { from: new Date(now.getFullYear(), 0, 1).getTime(), to: tomorrow };
  }
}

/** Turns the filters into listOrder arguments. */
export function filterVariables(filters: OrderFilters, now = new Date()): Record<string, unknown> {
  const variables: Record<string, unknown> = {};
  if (filters.packageStatus === "waiting") {
    variables.orderPackageStatus = { in: WAITING_FOR_SHIPMENT };
    variables.status = { nin: ["CANCELLED", "DRAFT", "REFUNDED", "WAITING_UPSELL_ACTION"] };
  } else if (filters.packageStatus === "requests") {
    variables.orderPackageStatus = { in: OPEN_REQUESTS };
  } else if (filters.packageStatus) {
    variables.orderPackageStatus = { eq: filters.packageStatus };
  }
  if (filters.paymentStatus) variables.orderPaymentStatus = { eq: filters.paymentStatus };
  if (filters.date) {
    const range = dateRange(filters.date, now);
    variables.orderedAt = { gte: range.from, lt: range.to };
  }
  if (filters.tag) variables.orderTagIds = { eq: filters.tag.id };
  if (filters.salesChannel) variables.salesChannelId = { eq: filters.salesChannel.id };
  if (filters.customer) variables.customerId = { eq: filters.customer.id };
  return variables;
}

function formatDay(timestamp: number): string {
  return new Intl.DateTimeFormat(LOCALE, { day: "numeric", month: "short" }).format(new Date(timestamp));
}

export function dateLabel(date: DatePreset | DateRange): string {
  if (typeof date === "string") return DATE_PRESETS[date];
  return `${formatDay(date.from)} - ${formatDay(date.to - 1)}`;
}

export function packageLabel(status: PackageFilter): string {
  if (status === "waiting") return "Kargo Bekleyenler";
  if (status === "requests") return "İptal ve İade Talepleri";
  return PACKAGE_STATUSES[status];
}

/** Short description of the active filters, for the list's section title. */
export function describeFilters(filters: OrderFilters): string[] {
  return [
    filters.packageStatus ? packageLabel(filters.packageStatus) : undefined,
    filters.paymentStatus ? PAYMENT_STATUSES[filters.paymentStatus] : undefined,
    filters.date ? dateLabel(filters.date) : undefined,
    filters.tag?.name,
    filters.salesChannel?.name,
    filters.customer?.name,
  ].filter((part): part is string => Boolean(part));
}

export function hasFilters(filters: OrderFilters): boolean {
  return describeFilters(filters).length > 0;
}
