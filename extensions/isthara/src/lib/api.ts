import { Cart, FoodCourt, FoodCourtSummary, LoginResult, MenuItem, Order } from "./types";

// The only host this extension sends requests to.
const API_ORIGIN = "https://api.isthara.com";
const TIMEOUT_MS = 15_000;

export class IstharaError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "IstharaError";
  }
}

/** The login is missing, expired or rejected by the server. */
export class AuthError extends IstharaError {
  constructor(message = "Your Isthara login has expired. Log in again.") {
    super(message, 401);
    this.name = "AuthError";
  }
}

type RequestOptions = { body?: unknown; token?: string };

function seg(value: string): string {
  return encodeURIComponent(value);
}

async function request<T>(method: "GET" | "POST" | "PUT", path: string, opts: RequestOptions = {}): Promise<T> {
  const url = new URL(path, API_ORIGIN);
  if (url.origin !== API_ORIGIN) throw new IstharaError("Refusing to call a host other than api.isthara.com.");

  const headers: Record<string, string> = { Accept: "application/json" };
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  // Isthara expects the bare JWT in this header, without a "Bearer" prefix.
  if (opts.token) headers["Authorization"] = opts.token;

  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    const timedOut = e instanceof Error && e.name === "TimeoutError";
    throw new IstharaError(
      timedOut ? "Isthara took too long to respond." : "Couldn't reach Isthara. Check your internet.",
    );
  }

  const text = await res.text();
  let json: unknown = undefined;
  try {
    json = text ? JSON.parse(text) : undefined;
  } catch {
    // Non-JSON body; handled below.
  }

  if (!res.ok) {
    if (opts.token && (res.status === 401 || res.status === 403)) throw new AuthError();
    throw new IstharaError(serverMessage(json) ?? `Isthara returned an error (${res.status}).`, res.status);
  }
  if (json === undefined) throw new IstharaError("Isthara sent a response this extension can't read.", res.status);
  return json as T;
}

/** A short, display-safe message from an error body. Never includes request data. */
function serverMessage(json: unknown): string | undefined {
  if (!json || typeof json !== "object") return undefined;
  const o = json as Record<string, unknown>;
  const raw = [o.details, o.message, o.error].find((v) => typeof v === "string" && v.trim());
  return typeof raw === "string" ? raw.trim().slice(0, 200) : undefined;
}

type Envelope<T> = { data: T };

// ---------- Public (no login) ----------

export async function getMenu(foodCourtId: string): Promise<MenuItem[]> {
  const res = await request<Envelope<MenuItem[] | null>>("PUT", "/foodcourt/menu/ist/v1/search/items", {
    body: { foodCourtId, itemType: null, mealCategory: null, vendorId: null, name: "" },
  });
  return Array.isArray(res.data) ? res.data : [];
}

/** Every public Isthara food court in India (about 1.3 MB). Callers filter and cache it. */
export async function getPublicFoodCourts(): Promise<FoodCourtSummary[]> {
  const res = await request<Envelope<FoodCourtSummary[] | null>>("GET", "/foodcourt/foodCourt/ist/publicFoodCourts");
  return Array.isArray(res.data) ? res.data : [];
}

export type OrderType = "DINE_IN" | "PICK_UP";

/** Dine-in and pick-up, as far as this food court offers them. Delivery needs an address, so it's left out. */
export function orderTypesOf(fc: FoodCourt): OrderType[] {
  return (fc.orderType ?? [])
    .filter((o) => o.active !== false)
    .map((o) => o.orderType)
    .filter((t): t is OrderType => t === "DINE_IN" || t === "PICK_UP");
}

/** The public list can omit modes entirely. Use the detailed food court for cart decisions. */
export function deliveryOnly(fc: FoodCourt): boolean {
  const active = fc.orderType?.filter((t) => t.active !== false) ?? [];
  return active.length > 0 && active.every((t) => t.orderType === "DELIVERY");
}

export async function requiresDeliveryCheckout(cart: Cart): Promise<boolean> {
  if (cart.orderType === "DELIVERY") return true;
  return Boolean(cart.foodCourtId && deliveryOnly(await getFoodCourt(cart.foodCourtId)));
}

export function orderTypeTitle(t: string | null | undefined): string {
  return t === "PICK_UP" ? "Pick Up" : t === "DELIVERY" ? "Delivery" : "Dine In";
}

// Keep only order modes observed during this command. Checkout still requires fresh details.
const knownModes = new Map<string, NonNullable<FoodCourt["orderType"]>>();

export function lastOrderModes(foodCourtId: string) {
  return knownModes.get(foodCourtId);
}

export async function getFoodCourt(foodCourtId: string): Promise<FoodCourt> {
  const res = await request<Envelope<FoodCourt>>("GET", `/foodcourt/foodCourt/ist/${seg(foodCourtId)}`);
  if (res.data?.orderType?.some((mode) => mode.active !== false)) knownModes.set(foodCourtId, res.data.orderType);
  return res.data;
}

// ---------- Login (OTP) ----------

export async function sendOtp(mobile: string): Promise<void> {
  await request("POST", "/user/userdetails/ist/login", {
    body: { countryCode: "91", deviceInfo: null, loginString: mobile },
  });
}

export async function resendOtp(mobile: string): Promise<void> {
  await request("POST", "/user/user/ist/resendotp", {
    body: { countryCode: "91", deviceInfo: null, mobile, otp: 0 },
  });
}

export async function verifyOtp(mobile: string, otp: string, deviceId: string): Promise<LoginResult> {
  const res = await request<Envelope<LoginResult>>("POST", "/user/userdetails/ist/validate", {
    body: {
      countryCode: "91",
      deviceInfo: {
        brand: null,
        deviceId,
        firebaseToken: null,
        heightPixels: 0,
        model: null,
        os: null,
        osVersion: null,
        widthPixels: 0,
      },
      forgotString: mobile,
      otp,
    },
  });
  const data = res.data;
  if (!data?.token || !data.user?.userId) throw new IstharaError("Isthara didn't return a login. Check the OTP.");
  return data;
}

// ---------- Logged in ----------

export async function getPoints(token: string, userId: string): Promise<number> {
  const res = await request<Envelope<number | null>>(
    "GET",
    `/foodcourt/corporate/ist/user/get/points/?userId=${seg(userId)}`,
    { token },
  );
  return typeof res.data === "number" ? res.data : 0;
}

export async function getCart(token: string, userId: string): Promise<Cart | null> {
  const res = await request<Envelope<Cart | null>>("GET", `/foodcourt/user/ist/cart?userId=${seg(userId)}`, { token });
  const cart = res.data;
  if (!cart) return null;
  return { ...cart, itemsList: Array.isArray(cart.itemsList) ? cart.itemsList : [] };
}

export async function putCart(token: string, cart: Cart): Promise<void> {
  await request("PUT", "/foodcourt/user/ist/cart", { token, body: cart });
}

/** Switches the cart between dining in and picking up. Pick-up can add a packing charge to the bill. */
export async function setOrderType(token: string, userId: string, orderType: OrderType): Promise<void> {
  await request("PUT", "/foodcourt/user/ist/cart/delivery", {
    token,
    body: { address: null, delivery: false, orderType, userId },
  });
}

/** Places the current server-side cart as an order, paid with Isthara points. Spends real points. */
export async function placeOrderWithPoints(token: string, userId: string, orderNote: string): Promise<Order> {
  const res = await request<Envelope<Order>>("POST", `/foodcourt/ist/order/create/${seg(userId)}`, {
    token,
    body: { orderNote },
  });
  return res.data ?? {};
}

export async function getOrders(token: string, userId: string, page = 0, size = 20): Promise<Order[]> {
  const res = await request<Envelope<unknown>>(
    "GET",
    `/foodcourt/ist/order/v1/${seg(userId)}?pageNo=${page}&size=${size}`,
    { token },
  );
  return extractList(res.data);
}

export async function getOrder(token: string, orderId: string): Promise<Order> {
  const res = await request<Envelope<Order>>("GET", `/foodcourt/ist/order/getOrder/${seg(orderId)}`, { token });
  return res.data ?? {};
}

/** Paged endpoints sometimes wrap the list (Spring "content", or similar). */
function extractList(data: unknown): Order[] {
  if (Array.isArray(data)) return data as Order[];
  if (data && typeof data === "object") {
    for (const key of ["content", "orders", "orderList", "data", "list"]) {
      const v = (data as Record<string, unknown>)[key];
      if (Array.isArray(v)) return v as Order[];
    }
  }
  return [];
}
