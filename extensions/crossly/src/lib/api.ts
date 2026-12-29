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

  /** The Crossly URL preference is unusable (not a URL, or plain http to a remote host). */
  get isBaseUrl(): boolean {
    return this.code === "insecure_base_url" || this.code === "invalid_base_url";
  }
}

/** The web app's origin, e.g. https://crossly.net (no trailing slash). */
export function webUrl(): string {
  const { baseUrl } = getPreferenceValues<Preferences>();
  const raw = (baseUrl || "https://crossly.net").trim().replace(/\/+$/, "");
  return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
}

const LOOPBACK_HOSTS = new Set(["localhost", "[::1]", "::1"]);

function isLoopback(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return LOOPBACK_HOSTS.has(host) || /^127(\.\d{1,3}){3}$/.test(host);
}

/**
 * Null when the Crossly URL is safe to send the token to: https, or plain http to a loopback address (the local demo
 * server). Anything else would put the Personal Access Token on the wire unencrypted, so no request is authenticated.
 */
export function insecureUrlError(): CrosslyError | null {
  let url: URL;
  try {
    url = new URL(webUrl());
  } catch {
    return new CrosslyError(
      0,
      "invalid_base_url",
      `"${webUrl()}" is not a valid Crossly URL. Fix it in the extension preferences.`,
    );
  }
  if (url.protocol === "https:") return null;
  if (url.protocol === "http:" && isLoopback(url.hostname)) return null;
  return new CrosslyError(
    0,
    "insecure_base_url",
    `The Crossly URL must start with https:// (plain http:// is allowed only for localhost). "${url.origin}" would send your token unencrypted.`,
  );
}

/** Absolute URL of a public API v1 path, e.g. apiUrl("/listings", { page: 1 }). */
export function apiUrl(path: string, query: Record<string, string | number | boolean | undefined> = {}): string {
  // Commands build this while rendering, so a malformed Crossly URL preference must not throw here. Fall back to the
  // default origin: authHeaders() sends no token, and parseResponse() / request() report the invalid preference.
  const origin = insecureUrlError()?.code === "invalid_base_url" ? "https://crossly.net" : webUrl();
  const url = new URL(`${origin}/api/v1${path}`);
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== "") url.searchParams.set(key, String(value));
  }
  return url.toString();
}

/** Request headers. The token is attached only when the Crossly URL passes insecureUrlError(). */
export function authHeaders(): Record<string, string> {
  const headers: Record<string, string> = { Accept: "application/json", "User-Agent": "crossly-raycast" };
  if (insecureUrlError()) return headers;
  const { apiKey } = getPreferenceValues<Preferences>();
  headers.Authorization = `Bearer ${apiKey.trim()}`;
  return headers;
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
  const insecure = insecureUrlError();
  if (insecure) throw insecure;
  if (!response.ok) throw await toError(response);
  return (await response.json()) as T;
}

/**
 * One Idempotency-Key per submission, not per HTTP call. The key is reused while the same payload is retried and the
 * outcome is unknown (network error, 5xx, 429), so a create whose response was lost is replayed by Crossly instead of
 * running twice. It rotates when the payload changes, and after any definite answer (2xx, or a 4xx that rejected the
 * request), so the next listing, or a corrected retry, gets a fresh key.
 */
export class SubmissionKey {
  private key: string | undefined;
  private fingerprint: string | undefined;

  /** The key for this payload: the pending one when the payload is unchanged, else a new one. */
  for(fingerprint: string): string {
    if (!this.key || this.fingerprint !== fingerprint) {
      this.key = randomUUID();
      this.fingerprint = fingerprint;
    }
    return this.key;
  }

  /** Forget the key: the next submission starts fresh. */
  rotate(): void {
    this.key = undefined;
    this.fingerprint = undefined;
  }
}

/** Keys for writes that aren't tied to a form (delist, offer replies), one per distinct method + URL + body. */
const actionKeys = new Map<string, SubmissionKey>();

function settled(status: number): boolean {
  return status < 500 && status !== 429;
}

/**
 * A one-off request (writes, enrichment reads). Writes carry an Idempotency-Key from `submission` (a form's
 * SubmissionKey) or, without one, a per-action key, so retrying the same write never doubles.
 */
export async function request<T>(
  method: "GET" | "POST" | "PATCH" | "DELETE",
  path: string,
  options: {
    query?: Record<string, string | number | boolean | undefined>;
    body?: unknown;
    submission?: SubmissionKey;
  } = {},
): Promise<T> {
  const insecure = insecureUrlError();
  if (insecure) throw insecure;
  const url = apiUrl(path, options.query);
  const body = options.body === undefined ? undefined : JSON.stringify(options.body);
  const headers: Record<string, string> = authHeaders();
  if (body !== undefined) headers["Content-Type"] = "application/json";

  let submission: SubmissionKey | undefined;
  const fingerprint = `${method} ${url} ${body ?? ""}`;
  if (method !== "GET") {
    submission = options.submission;
    if (!submission) {
      submission = actionKeys.get(fingerprint) ?? new SubmissionKey();
      actionKeys.set(fingerprint, submission);
    }
    headers["Idempotency-Key"] = submission.for(fingerprint);
  }

  // A thrown fetch (offline, timeout) leaves the key pending: the write may or may not have happened.
  const response = await fetch(url, { method, headers, body });
  // The key is released only once the answer has been read in full. If a success body is cut off, the caller sees a
  // failure and its unchanged retry must reuse the key, so Crossly replays the write instead of running it twice.
  const settle = () => {
    if (submission && settled(response.status)) {
      submission.rotate();
      if (!options.submission) actionKeys.delete(fingerprint);
    }
  };
  if (!response.ok) {
    const error = await toError(response);
    settle();
    throw error;
  }
  if (response.status === 204) {
    settle();
    return undefined as T;
  }
  const result = (await response.json()) as T;
  settle();
  return result;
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
