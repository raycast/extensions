import { Color, Icon, Image } from "@raycast/api";
import { friendlyCourtName } from "./foodcourts";
import { clean } from "./format";
import { Order } from "./types";

// Read from GET /foodcourt/ist/order/v1/{userId}, checked against real orders on 2026-12-04.
// Each order has one vendorOrderDetails entry per restaurant, each with its own status and items.

type RawItem = {
  itemName?: string;
  itemQuantity?: number;
  cancelledQuantity?: number;
  markUpTotalPrice?: number;
  markUpTotalTax?: number;
  veg?: boolean;
  itemId?: string;
};
type RawVendor = {
  vendorId?: string;
  vendorName?: string;
  orderStatus?: string;
  markUpTotalPrice?: number;
  markUpTotalTax?: number;
  items?: RawItem[];
};

export type OrderState = "preparing" | "ready" | "collected" | "cancelled";

export type ParsedOrder = {
  id: string;
  number: string;
  placed?: Date;
  total: number;
  foodCourtId?: string;
  foodCourt?: string;
  type?: string;
  state: OrderState;
  vendors: {
    id?: string;
    name: string;
    state: OrderState;
    items: { id?: string; name: string; qty: number; price: number }[];
  }[];
};

function stateOf(status: string | undefined): OrderState {
  const s = (status ?? "").toUpperCase();
  if (/CANCEL|REJECT/.test(s)) return "cancelled";
  if (s === "READY") return "ready";
  if (/PAST|COMPLETE|DELIVERED|SERVED/.test(s)) return "collected";
  return "preparing"; // NEW, ORDER_PLACED, PENDING and anything else not finished
}

// Order of urgency, so an order shows its least finished restaurant.
const RANK: OrderState[] = ["preparing", "ready", "collected", "cancelled"];

/**
 * Isthara stores order times in IST but labels them "+00:00". Reading the clock time as IST
 * gives the real moment; trusting the label puts every order 5.5 hours in the future.
 */
export function istDate(s: unknown): Date | undefined {
  if (typeof s !== "string") return undefined;
  const m = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?)/.exec(s);
  if (!m) return undefined;
  const d = new Date(`${m[1]}+05:30`);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

export function parseOrder(o: Order): ParsedOrder {
  const vendors = ((o.vendorOrderDetails as RawVendor[] | undefined) ?? []).map((v) => ({
    id: v.vendorId,
    name: clean(v.vendorName) || "Restaurant",
    state: stateOf(v.orderStatus),
    items: (v.items ?? []).map((i) => ({
      id: i.itemId,
      name: clean(i.itemName),
      qty: Math.max(0, (i.itemQuantity ?? 1) - (i.cancelledQuantity ?? 0)),
      price: (i.markUpTotalPrice ?? 0) + (i.markUpTotalTax ?? 0),
    })),
  }));
  const state = vendors.length
    ? vendors.map((v) => v.state).sort((a, b) => RANK.indexOf(a) - RANK.indexOf(b))[0]
    : "collected";
  return {
    id: String(o.orderId ?? ""),
    number: String(o.orderNum ?? "").replace(/^#/, ""),
    placed: istDate(o.createdTimestamp),
    total: typeof o.totalPrice === "number" ? o.totalPrice : 0,
    foodCourtId: typeof o.foodCourtId === "string" ? o.foodCourtId : undefined,
    foodCourt: friendlyCourtName(typeof o.foodCourtName === "string" ? o.foodCourtName : undefined),
    type: typeof o.orderType === "string" ? o.orderType : undefined,
    state,
    vendors,
  };
}

export const STATE_LABEL: Record<OrderState, string> = {
  preparing: "Preparing",
  ready: "Ready",
  collected: "Collected",
  cancelled: "Cancelled",
};

export const STATE_COLOR: Record<OrderState, Color> = {
  preparing: Color.Orange,
  ready: Color.Green,
  collected: Color.SecondaryText,
  cancelled: Color.Red,
};

export function stateIcon(state: OrderState): Image.ImageLike {
  const source = { preparing: Icon.Clock, ready: Icon.CheckCircle, collected: Icon.Check, cancelled: Icon.XMarkCircle }[
    state
  ];
  return { source, tintColor: STATE_COLOR[state] };
}

/** "Dine In", "Pick Up", "Delivery". */
export function orderTypeLabel(t?: string): string | undefined {
  return t
    ? t
        .replace(/_/g, " ")
        .toLowerCase()
        .replace(/\b\w/g, (c) => c.toUpperCase())
    : undefined;
}

/** Orders worth showing in the menu bar. Isthara leaves orders on READY after pickup, so ready ones drop off after an hour. */
export function isActive(o: ParsedOrder, now = Date.now()): boolean {
  if (o.state !== "preparing" && o.state !== "ready") return false;
  const window = o.state === "ready" ? 60 * 60_000 : 3 * 60 * 60_000;
  return !o.placed || now - o.placed.getTime() < window;
}

export function formatPlaced(d: Date): string {
  return d.toLocaleString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}
