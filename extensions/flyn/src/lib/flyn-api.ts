/**
 * Minimal client for the public Flyn REST API (https://www.flyn.to/docs).
 * Pure: no Raycast imports, the fetch implementation is injectable, so the
 * request shapes and error handling are unit tested offline.
 *
 * Every endpoint used here accepts both credential types the extension can
 * hold: an API key (flyn_sk_live_...) and a Flyn sign-in token
 * (flyn_mcp_at_...). Field names follow lib/openapi.json in the Flyn repo.
 */

export const FLYN_ORIGIN = "https://www.flyn.to";

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** Returns a fresh bearer token for each request (OAuth tokens rotate hourly). */
export type TokenProvider = () => Promise<string>;

export interface FlynLink {
  id: string;
  slug: string;
  url: string;
  shortUrl: string;
  domain: string;
  title: string | null;
  clicks: number;
  botClicks: number;
  qrScans: number;
  totalClicks: number;
  status: "active" | "expired" | "archived";
  tags: string[];
  createdAt: string;
  expiresAt: string | null;
  password: boolean;
  conversionTracking: boolean;
  conversions: number;
  conversionValueCents: number;
  conversionCurrency: string | null;
}

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasMore: boolean;
}

export interface LinkList {
  links: FlynLink[];
  pagination: Pagination;
}

export interface ShortenResult {
  id: string;
  slug: string;
  shortUrl: string;
  expiresAt: string | null;
  authenticated: boolean;
}

export interface Click {
  id: string;
  timestamp: string;
  country: string | null;
  city: string | null;
  device: string | null;
  os: string | null;
  browser: string | null;
  referrer: string | null;
}

export interface ClickList {
  clicks: Click[];
  pagination: Pagination;
  planLimits: { advancedAnalytics: boolean; retentionDays: number | null };
}

export interface LinkQr {
  shortUrl: string;
  qrDataUrl: string;
}

/** An error response from the Flyn API, with the documented envelope fields. */
export class FlynApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly upgradeUrl?: string;

  constructor(status: number, message: string, code?: string, upgradeUrl?: string) {
    super(message);
    this.name = "FlynApiError";
    this.status = status;
    this.code = code;
    this.upgradeUrl = upgradeUrl;
  }

  /** True when the fix is a paid plan (Free monthly cap or a Pro-only option). */
  get isUpgradeRequired(): boolean {
    return this.code === "UPGRADE_REQUIRED" || this.code === "MONTHLY_LIMIT";
  }

  /** Absolute upgrade URL. The API sends a path such as /pricing. */
  get upgradeLink(): string {
    const path = this.upgradeUrl && this.upgradeUrl.startsWith("/") ? this.upgradeUrl : "/pricing";
    return `${FLYN_ORIGIN}${path}`;
  }
}

export interface ListLinksOptions {
  search?: string;
  page?: number;
  limit?: number;
  sort?: "created_at" | "clicks" | "slug" | "title";
  order?: "asc" | "desc";
}

/** Which credential the client sends: shapes the 401 message. */
export type CredentialType = "apiKey" | "signIn";

export interface FlynClientOptions {
  credential?: CredentialType;
  /**
   * Called once when Flyn answers 401. The request is then retried once with a
   * fresh token from the provider (used to drop a dead browser sign-in).
   */
  onUnauthorized?: () => Promise<void>;
}

export class FlynClient {
  private readonly token: TokenProvider;
  private readonly fetchImpl: FetchLike;
  private readonly options: FlynClientOptions;

  constructor(
    token: TokenProvider,
    fetchImpl: FetchLike = (input, init) => fetch(input, init),
    options: FlynClientOptions = {},
  ) {
    this.token = token;
    this.fetchImpl = fetchImpl;
    this.options = options;
  }

  /** POST /api/shorten: the same quick shortener the Flyn browser extension uses. */
  shorten(url: string, slug?: string): Promise<ShortenResult> {
    const body: Record<string, string> = { url };
    if (slug) body.slug = slug;
    return this.request<ShortenResult>("POST", "/api/shorten", body);
  }

  /** GET /api/links: search matches back-half, destination and title. */
  listLinks(options: ListLinksOptions = {}): Promise<LinkList> {
    const params = new URLSearchParams();
    const search = options.search?.trim();
    if (search) params.set("search", search.slice(0, 100));
    params.set("page", String(Math.max(1, Math.floor(options.page ?? 1))));
    params.set("limit", String(Math.min(100, Math.max(1, Math.floor(options.limit ?? 50)))));
    if (options.sort) params.set("sort", options.sort);
    if (options.order) params.set("order", options.order);
    return this.request<LinkList>("GET", `/api/links?${params.toString()}`);
  }

  /** GET /api/links/{id}/clicks: newest first, human clicks only. */
  listClicks(linkId: string, options: { page?: number; limit?: number } = {}): Promise<ClickList> {
    const params = new URLSearchParams({
      page: String(Math.max(1, Math.floor(options.page ?? 1))),
      limit: String(Math.min(1000, Math.max(1, Math.floor(options.limit ?? 1000)))),
    });
    return this.request<ClickList>("GET", `/api/links/${encodeURIComponent(linkId)}/clicks?${params.toString()}`);
  }

  /** GET /api/links/{id}/qr: a PNG in the default colours, available on every plan. */
  linkQr(linkId: string, size = 512): Promise<LinkQr> {
    const params = new URLSearchParams({ format: "png", size: String(size) });
    return this.request<LinkQr>("GET", `/api/links/${encodeURIComponent(linkId)}/qr?${params.toString()}`);
  }

  private async request<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
    try {
      return await this.send<T>(method, path, body);
    } catch (error) {
      const { onUnauthorized } = this.options;
      if (!(error instanceof FlynApiError) || error.status !== 401 || !onUnauthorized) throw error;
      await onUnauthorized();
      return this.send<T>(method, path, body);
    }
  }

  private async send<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
    const token = await this.token();
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
    };
    if (body !== undefined) headers["Content-Type"] = "application/json";

    let res: Response;
    try {
      res = await this.fetchImpl(`${FLYN_ORIGIN}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new FlynApiError(0, "Could not reach Flyn. Check your internet connection and try again.");
    }

    const text = await res.text();
    let data: unknown = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = null;
      }
    }

    if (!res.ok) {
      throw errorFromResponse(res.status, data, res.headers.get("retry-after"), this.options.credential);
    }
    if (data === null || typeof data !== "object") {
      throw new FlynApiError(res.status, "Flyn sent an unexpected response. Try again in a moment.");
    }
    return data as T;
  }
}

export function errorFromResponse(
  status: number,
  data: unknown,
  retryAfter?: string | null,
  credential?: CredentialType,
): FlynApiError {
  const envelope = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
  const code = typeof envelope.code === "string" ? envelope.code : undefined;
  const upgradeUrl = typeof envelope.upgradeUrl === "string" ? envelope.upgradeUrl : undefined;
  let message = typeof envelope.error === "string" && envelope.error ? envelope.error : "";

  if (status === 401) {
    message =
      credential === "apiKey"
        ? "Flyn did not accept your API key. Check the API Key in the extension preferences, or clear it to sign in with your Flyn account instead."
        : credential === "signIn"
          ? "Flyn did not accept your sign-in. Run the command again to sign in with your Flyn account."
          : "Flyn did not accept your credentials. Check the API key in the extension preferences, or sign out and sign in again.";
  } else if (status === 429 && !message) {
    message = "Too many requests. Try again in a minute.";
  } else if (!message) {
    message = `Flyn returned an error (HTTP ${status}).`;
  }
  if (status === 429 && retryAfter && /^\d+$/.test(retryAfter) && !code) {
    message = `${message} You can retry in ${retryAfter} seconds.`;
  }
  return new FlynApiError(status, message, code, upgradeUrl);
}
