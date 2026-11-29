import { getPreferenceValues } from "@raycast/api";
import { randomUUID } from "node:crypto";

/** The `{ error: { code, message } }` envelope every /v1 error answers with. */
export class CrosslyError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "CrosslyError";
    this.status = status;
    this.code = code;
  }

  get isAuth(): boolean {
    return this.status === 401;
  }
}

/** The web app's origin, e.g. https://crossly.net (no trailing slash). */
export function webUrl(): string {
  const { baseUrl } = getPreferenceValues<Preferences>();
  const raw = (baseUrl || "https://crossly.net").trim().replace(/\/+$/, "");
  return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
}

/** Absolute URL of a public API v1 path, e.g. apiUrl("/listings", { page: 1 }). */
export function apiUrl(path: string, query: Record<string, string | number | boolean | undefined> = {}): string {
  const url = new URL(`${webUrl()}/api/v1${path}`);
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== "") url.searchParams.set(key, String(value));
  }
  return url.toString();
}

export function authHeaders(): Record<string, string> {
  const { apiKey } = getPreferenceValues<Preferences>();
  return {
    Authorization: `Bearer ${apiKey.trim()}`,
    Accept: "application/json",
    "User-Agent": "crossly-raycast",
  };
}

/** Turns a non-2xx response into a CrosslyError, reading the /v1 error envelope when there is one. */
async function toError(response: Response): Promise<CrosslyError> {
  let code = `http_${response.status}`;
  let message = response.statusText || `Request failed (${response.status})`;
  try {
    const body = (await response.json()) as { error?: { code?: string; message?: string } | string; message?: string };
    if (body && typeof body.error === "object" && body.error) {
      code = body.error.code ?? code;
      message = body.error.message ?? message;
    } else if (typeof body?.error === "string") {
      code = body.error;
      message = body.message ?? body.error;
    } else if (typeof body?.message === "string") {
      message = body.message;
    }
  } catch {
    // Not JSON: keep the status text.
  }
  if (response.status === 401) message = "Your Crossly token is invalid, expired or revoked.";
  if (response.status === 403 && code === `http_403`) message = "Your token is missing a scope this command needs.";
  return new CrosslyError(response.status, code, message);
}

/** parseResponse for useFetch: JSON on 2xx, CrosslyError otherwise. */
export async function parseResponse<T>(response: Response): Promise<T> {
  if (!response.ok) throw await toError(response);
  return (await response.json()) as T;
}

/** A one-off request (writes, enrichment reads). POST/PATCH carry an Idempotency-Key so a retry never doubles. */
export async function request<T>(
  method: "GET" | "POST" | "PATCH" | "DELETE",
  path: string,
  options: { query?: Record<string, string | number | boolean | undefined>; body?: unknown } = {},
): Promise<T> {
  const headers: Record<string, string> = authHeaders();
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (method !== "GET") headers["Idempotency-Key"] = randomUUID();
  const response = await fetch(apiUrl(path, options.query), {
    method,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  if (!response.ok) throw await toError(response);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

// ─── Shapes (only the fields this extension reads) ───────────────────────────

export interface Pagination {
  page: number;
  limit: number;
  total?: number;
  totalPages?: number;
}

export interface ListEnvelope<T> {
  data: T[];
  pagination?: Pagination;
}

export type ListingStatus = "draft" | "active" | "sold" | "paused" | "archived";

export interface PriceSummary {
  amount: number;
  currency: string;
  count: number;
}

/** GET /v1/listings rows. Decimal columns arrive as strings. */
export interface Listing {
  id: string;
  title: string | null;
  name: string | null;
  description: string | null;
  price: string | null;
  currency: string | null;
  images: string[] | null;
  status: ListingStatus | string;
  condition: string | null;
  brand: string | null;
  size: string | null;
  sku: string | null;
  quantity: number;
  quantityAvailable: number;
  createdAt: string;
  updatedAt: string;
  soldAt: string | null;
  pricing?: { avgAsking: PriceSummary | null; avgSale: PriceSummary | null };
}

export interface PlatformListing {
  id: string;
  platform: string;
  platformListingId: string;
  platformListingUrl: string | null;
  status: string;
  listedAt: string | null;
  views: number;
  favorites: number;
  errorMessage: string | null;
}

/** GET /v1/listings/:id */
export interface ListingDetail extends Listing {
  platformListings: PlatformListing[];
}

/** One hit of GET /v1/search. */
export interface SearchHit {
  type: string;
  id: string;
  title: string;
  subtitle: string | null;
  imageUrl: string | null;
  platforms: string[];
  status: string | null;
  amountCents: number | null;
  currency: string | null;
  at: string | null;
}

export interface SearchResponse {
  groups: { type: string; total: number; hits: SearchHit[] }[];
}

/** GET /v1/inventory rows. */
export interface InventoryItem {
  id: string;
  sku: string | null;
  defaultTitle: string;
  quantity: number;
  quantityAvailable: number;
  quantityReserved: number;
  quantitySold: number;
  originalPrice: string | null;
  costBasisCents: number | null;
  condition: string | null;
  brand: string | null;
  size: string | null;
  images: string[];
  warehouseLocation: string | null;
  storageBin: string | null;
  storageNote: string | null;
  status: string;
  labels: string[];
  notes: string | null;
  category: { main: string | null; sub: string | null } | null;
  createdAt: string;
}

/** GET /v1/sales rows. Money columns are decimal strings in `currency` (null = USD). */
export interface Sale {
  id: string;
  listingId: string | null;
  inventoryItemId: string | null;
  orderId: string | null;
  platform: string;
  platformOrderId: string | null;
  salePrice: string | null;
  currency: string | null;
  platformFee: string | null;
  shippingCost: string | null;
  costOfGoods: string | null;
  detectedAt: string;
  cancelledAt: string | null;
}

/** GET /v1/offers rows (Crossly marketplace offers). */
export interface Offer {
  id: string;
  status: string;
  amountCents: number;
  listedTotalCents: number | null;
  isBundle: boolean;
  items: { slug: string; title: string | null; priceCents: number; active: boolean }[];
  message: string | null;
  parentOfferId: string | null;
  expiresAt: string;
  createdAt: string;
}

/** GET /v1/accounts rows (cookie-connected marketplaces). */
export interface PlatformAccount {
  id: string;
  platform: string;
  accountSlot: number;
  label: string | null;
  platformUsername: string | null;
  status: string;
}

/** GET /v1/connections rows (OAuth-connected marketplaces). */
export interface PlatformConnection {
  id: string;
  platform: string;
  isActive: boolean;
  shopUrl: string | null;
}

/** GET /v1/platforms rows. */
export interface PlatformInfo {
  id: string;
  name: string;
}

/** POST /v1/listings answer. */
export interface CreateListingResponse {
  listing: { id: string };
  jobs: { platform: string; jobId: string }[];
  skipped: { platform: string; reason: string; code?: string }[];
  bulkJobId: string | null;
}
