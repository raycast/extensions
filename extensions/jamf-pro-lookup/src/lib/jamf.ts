/**
 * Jamf Pro API client. Read-only.
 *
 * Rules this file enforces for the whole extension:
 * 1. GET only. The OAuth client-credentials token POST below is the single
 *    non-GET request. There is no jamfPost/put/patch/delete, and no lock, wipe,
 *    blank push, recon, policy run, MDM command or profile write.
 * 2. No secrets in the UI or logs. FileVault recovery keys and LAPS passwords
 *    are never requested, stored or rendered. Disk encryption is shown as
 *    status only, and key-bearing fields are stripped by scrubSecrets.
 * 3. Tokens, the client secret and Authorization headers are never logged.
 *    Requests need https (plain http only to localhost in development mode),
 *    redirects are refused, and a cached token is only reused for the tenant,
 *    client ID and client secret it was issued to.
 * 4. No Raycast AI tools are registered.
 * 5. From USER_AND_LOCATION only the username and real name are shown. Email,
 *    phone and position are dropped before results are cached (api.ts).
 */

import { createHash } from "node:crypto";
import { environment, getPreferenceValues, LocalStorage } from "@raycast/api";

interface CachedToken {
  accessToken: string;
  /** epoch ms at which we stop reusing this token (already includes the safety margin) */
  expiresAt: number;
  /** Tenant and client the token was issued for, so it's never sent elsewhere. */
  baseUrl?: string;
  clientId?: string;
  /** Hash of the secret it was issued for, so a changed secret takes effect at once. */
  secretHash?: string;
}

/** Short one-way fingerprint of the client secret; the secret itself is never stored. */
function secretHash(secret: string): string {
  return createHash("sha256").update(secret).digest("hex").slice(0, 16);
}

const TOKEN_STORAGE_KEY = "jamf.oauth.token.v2";
/** Refresh up to this many ms before expiry (less for short-lived tokens). */
const EXPIRY_SKEW_MS = 60_000;

/** Thrown for API/auth failures; `status` is the HTTP status when known. */
export class JamfError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = "JamfError";
    this.status = status;
  }
}

/**
 * Normalized base URL: origin plus any path, with no query, fragment or
 * trailing slash. Falls back to the trimmed preference if it doesn't parse.
 */
export function getBaseUrl(): string {
  const raw = getPreferenceValues<Preferences>().jamfUrl.trim();
  try {
    const url = new URL(raw);
    return `${url.origin}${url.pathname}`.replace(/\/+$/, "");
  } catch {
    return raw.replace(/\/+$/, "");
  }
}

/**
 * Namespace for cached results and local storage: the base URL plus a hash of
 * the client ID. Switching API clients on the same tenant (e.g. to a role
 * limited to one site) then never shows records the new client can't read.
 */
export function getCacheScope(): string {
  const clientId = getPreferenceValues<Preferences>().clientId.trim();
  return `${getBaseUrl()}#${createHash("sha256").update(clientId).digest("hex").slice(0, 16)}`;
}

/**
 * First argument of every useCachedPromise: the cache scope plus the query's
 * name. useCachedPromise namespaces its cache by the fetcher's source text,
 * which minification can make identical in two commands; the name keeps
 * different queries from ever sharing an entry.
 */
export function cacheKey(name: string): string {
  return `${getCacheScope()}|${name}`;
}

/** A request (headers and body) that takes longer than this is abandoned. */
const REQUEST_TIMEOUT_MS = 30_000;
const TIMEOUT_MESSAGE = "Jamf Pro didn't respond within 30 seconds. Try again in a moment.";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Base URL for API requests. Requires https so the client secret and bearer
 * token never travel in plain text; plain http to localhost is allowed only in
 * development mode, for local testing. Rejects URLs carrying
 * credentials, a query or a fragment.
 */
function getApiBaseUrl(): string {
  let url: URL;
  try {
    url = new URL(getPreferenceValues<Preferences>().jamfUrl.trim());
  } catch {
    throw new JamfError("The Jamf Pro URL in preferences isn't a valid URL.");
  }
  const devLocal = environment.isDevelopment && url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname);
  if (url.protocol !== "https:" && !devLocal) {
    throw new JamfError("The Jamf Pro URL must start with https://.");
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new JamfError("The Jamf Pro URL should be just the server address, e.g. https://your-tenant.jamfcloud.com.");
  }
  return getBaseUrl();
}

/**
 * The only fetch in the extension. Allows GET, plus POST to the token endpoint
 * alone; refuses redirects; gives up after REQUEST_TIMEOUT_MS; turns network
 * failures into a JamfError. Messages name no host, so the tenant doesn't end
 * up in toasts or error reports.
 */
async function safeFetch(url: string, init: RequestInit): Promise<Response> {
  const isTokenRequest = url === `${getApiBaseUrl()}/api/oauth/token`;
  if (init.method !== "GET" && !(isTokenRequest && init.method === "POST")) {
    throw new JamfError("Blocked a non-GET request: this extension is read-only.");
  }
  try {
    // A redirect could carry the secret or token to another host; Jamf's API
    // doesn't redirect, so treat one as an error.
    return await fetch(url, { ...init, redirect: "error", signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  } catch (err) {
    if (err instanceof Error && err.name === "TimeoutError") throw new JamfError(TIMEOUT_MESSAGE);
    const cause = err instanceof Error && err.cause instanceof Error ? err.cause.message : "";
    if (/certificate|cert_|self[- ]signed|unable to verify/i.test(cause)) {
      throw new JamfError("Jamf Pro presented a TLS certificate that couldn't be verified. Check the Jamf Pro URL.");
    }
    if (/redirect/i.test(cause)) {
      throw new JamfError("Jamf Pro answered with a redirect, which the extension refuses. Check the Jamf Pro URL.");
    }
    throw new JamfError("Couldn't connect to Jamf Pro. Check the Jamf Pro URL and your network.");
  }
}

let inFlightToken: Promise<string> | null = null;

/** Read a still-valid token from LocalStorage, or null. */
async function readCachedToken(): Promise<string | null> {
  const raw = await LocalStorage.getItem<string>(TOKEN_STORAGE_KEY);
  if (!raw) return null;
  const prefs = getPreferenceValues<Preferences>();
  try {
    const parsed = JSON.parse(raw) as CachedToken;
    // A new URL, client ID or secret means new credentials: re-authenticate
    // instead of reusing a token the old ones earned.
    const sameCredentials =
      parsed.baseUrl === getBaseUrl() &&
      parsed.clientId === prefs.clientId.trim() &&
      parsed.secretHash === secretHash(prefs.clientSecret.trim());
    if (sameCredentials && parsed.accessToken && parsed.expiresAt > Date.now()) {
      return parsed.accessToken;
    }
  } catch {
    // fall through to refetch
  }
  return null;
}

/** Fetch a fresh OAuth token via client-credentials and cache it. */
async function fetchToken(): Promise<string> {
  const prefs = getPreferenceValues<Preferences>();
  const clientId = prefs.clientId.trim();
  const clientSecret = prefs.clientSecret.trim();
  const base = getApiBaseUrl();

  const body = new URLSearchParams({
    grant_type: "client_credentials",
    client_id: clientId,
    client_secret: clientSecret,
  });

  const res = await safeFetch(`${base}/api/oauth/token`, {
    // The token endpoint is the only non-GET request.
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });

  if (!res.ok) {
    if (res.status === 400 || res.status === 401) {
      throw new JamfError("Authentication failed. Check the Client ID and Client Secret in preferences.", res.status);
    }
    throw new JamfError(`Token request failed (HTTP ${res.status}).`, res.status);
  }

  let json: { access_token?: string; expires_in?: number; token_type?: string };
  try {
    json = (await res.json()) as typeof json;
  } catch (err) {
    if (err instanceof Error && err.name === "TimeoutError") throw new JamfError(TIMEOUT_MESSAGE);
    throw new JamfError("Unexpected non-JSON token response from Jamf Pro.");
  }
  if (!json.access_token) {
    throw new JamfError("Token response did not contain an access_token.");
  }

  const expiresInMs = (json.expires_in ?? 300) * 1000;
  // Stop reusing the token a little before it expires; a fixed 60 s margin
  // would mean never reusing tokens that only live 60 s or less.
  const skewMs = Math.min(EXPIRY_SKEW_MS, expiresInMs / 4);
  const cached: CachedToken = {
    accessToken: json.access_token,
    expiresAt: Date.now() + expiresInMs - skewMs,
    baseUrl: base,
    clientId,
    secretHash: secretHash(clientSecret),
  };
  await LocalStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(cached));
  // Never log json or cached: both contain the bearer token.
  return json.access_token;
}

/** Return a valid bearer token, reusing the cached one until near expiry. */
export async function getToken(): Promise<string> {
  const cached = await readCachedToken();
  if (cached) return cached;
  // De-dupe concurrent refreshes (e.g. several list rows loading at once).
  if (!inFlightToken) {
    inFlightToken = fetchToken().finally(() => {
      inFlightToken = null;
    });
  }
  return inFlightToken;
}

/**
 * Force the next getToken() to re-authenticate (used on 401). Only drops the
 * cached token if it's still the one that failed, so a request that gets its
 * 401 late doesn't throw away a token another request already refreshed.
 */
async function invalidateToken(failed: string): Promise<void> {
  const raw = await LocalStorage.getItem<string>(TOKEN_STORAGE_KEY);
  if (!raw) return;
  try {
    if ((JSON.parse(raw) as CachedToken).accessToken !== failed) return;
  } catch {
    // unreadable entry: drop it
  }
  await LocalStorage.removeItem(TOKEN_STORAGE_KEY);
}

/**
 * Endpoints that return FileVault recovery keys, recovery lock or LAPS
 * passwords, or the device lock PIN. The extension never needs them, so requests to them are refused
 * even if the API role would allow it.
 */
export const SECRET_ENDPOINT_PATTERN =
  /filevault|recovery-?key|recovery-lock|local-admin-password|laps|device-lock-pin|\/password\b/i;

function assertNotSecretEndpoint(path: string): void {
  if (SECRET_ENDPOINT_PATTERN.test(path)) {
    throw new JamfError("Blocked a request for secret data: this extension never reads it.");
  }
}

export type QueryParams = Record<string, string | number | string[] | undefined>;

function buildUrl(path: string, params?: QueryParams): string {
  const base = getApiBaseUrl();
  const url = new URL(path.startsWith("/") ? `${base}${path}` : `${base}/${path}`);
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value === undefined) continue;
      if (Array.isArray(value)) {
        // Repeat the key for array params (e.g. section=GENERAL&section=HARDWARE).
        for (const v of value) url.searchParams.append(key, v);
      } else {
        url.searchParams.append(key, String(value));
      }
    }
  }
  return url.toString();
}

/**
 * The only request helper, and GET only. Handles bearer auth, a single 401 retry
 * with a fresh token, and JSON parsing. Works for both the modern `/api` and
 * classic `/JSSResource` endpoints (both accept Bearer tokens + JSON Accept).
 */
export async function jamfGet<T>(path: string, params?: QueryParams): Promise<T> {
  assertNotSecretEndpoint(path);
  const url = buildUrl(path, params);

  const doFetch = async (token: string): Promise<Response> =>
    safeFetch(url, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
    });

  let token = await getToken();
  let res = await doFetch(token);

  if (res.status === 401) {
    // The token may be stale or revoked: discard it, re-auth and retry once.
    await res.body?.cancel().catch(() => undefined);
    await invalidateToken(token);
    token = await getToken();
    res = await doFetch(token);
  }

  for (let attempt = 0; res.status === 429 && attempt < MAX_RATE_LIMIT_RETRIES; attempt++) {
    // Jamf Cloud rate-limits bursts (e.g. member lookups for a large group): wait and retry.
    const delay = retryDelayMs(res, attempt);
    await res.body?.cancel().catch(() => undefined);
    await new Promise((resolve) => setTimeout(resolve, delay));
    res = await doFetch(token);
  }

  if (!res.ok) {
    throw new JamfError(describeHttpError(res.status), res.status);
  }

  // Some classic endpoints can return empty bodies; guard the parse. The
  // timeout also covers reading the body.
  let text: string;
  try {
    text = await res.text();
  } catch (err) {
    throw new JamfError(
      err instanceof Error && err.name === "TimeoutError" ? TIMEOUT_MESSAGE : "Jamf Pro's response was cut off.",
    );
  }
  if (!text) return {} as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new JamfError("Unexpected non-JSON response from Jamf Pro.");
  }
}

/** Retries after a 429, and the longest wait before each. */
const MAX_RATE_LIMIT_RETRIES = 2;
const MAX_RETRY_WAIT_MS = 10_000;

/** The wait a 429 asks for in Retry-After (seconds or an HTTP date), else 1 s then 2 s. */
function retryDelayMs(res: Response, attempt: number): number {
  const header = res.headers.get("retry-after");
  const seconds = header ? Number(header) : NaN;
  const asked = Number.isFinite(seconds) ? seconds * 1000 : header ? Date.parse(header) - Date.now() : NaN;
  return Math.min(Number.isFinite(asked) && asked > 0 ? asked : 1000 * 2 ** attempt, MAX_RETRY_WAIT_MS);
}

/**
 * Every result of a paginated `/api` list endpoint, following pages until
 * totalCount is reached so large tenants aren't cut off at one page.
 */
export async function jamfGetAll<T>(path: string, params: QueryParams = {}, pageSize = 2000): Promise<T[]> {
  const all: T[] = [];
  for (let page = 0; ; page++) {
    const res = await jamfGet<{ totalCount?: number; results?: T[] }>(path, {
      ...params,
      "page-size": pageSize,
      page,
    });
    const results = res.results ?? [];
    all.push(...results);
    if (results.length < pageSize || all.length >= (res.totalCount ?? all.length)) return all;
  }
}

function describeHttpError(status: number): string {
  switch (status) {
    case 401:
      return "Unauthorized (401). The token was rejected. Check the Client ID and Client Secret.";
    case 403:
      return "Forbidden (403). The API Role is likely missing a required Read privilege.";
    case 404:
      return "Not found (404). The record or endpoint does not exist on this tenant.";
    case 429:
      return "Rate limited (429). Too many requests; try again in a moment.";
    default:
      return `Jamf Pro request failed (HTTP ${status}).`;
  }
}

/**
 * Strip any field that could carry a recovery key or an admin/LAPS password
 * before it reaches the UI. A read-only role shouldn't return these, but the
 * extension doesn't rely on that.
 *
 * Escrow status (validity, present, enabled) is still shown, so a field is only
 * stripped when its name looks key- or password-bearing and doesn't read as a
 * status field: `personalRecoveryKey` is stripped, while
 * `individualRecoveryKeyValidityStatus` and `institutionalRecoveryKeyPresent`
 * are kept.
 */
const SECRET_KEY_PATTERN =
  /(recoveryKey|recovery_key|fileVaultKey|password|passwd|passcode|secret|token|bypass|apiKey|api_key|privateKey|private_key|key$)/i;
const STATUS_ALLOW_PATTERN =
  /(status|present|validity|state|enabled|escrowed|percent|compliant|compliantwithprofile)$/i;

function isSecretField(name: string): boolean {
  return SECRET_KEY_PATTERN.test(name) && !STATUS_ALLOW_PATTERN.test(name);
}

export function scrubSecrets<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((v) => scrubSecrets(v)) as unknown as T;
  }
  if (value && typeof value === "object") {
    // Drop secret-bearing fields, keep statuses.
    const kept = Object.entries(value as Record<string, unknown>)
      .filter(([k]) => !isSecretField(k))
      .map(([k, v]) => [k, scrubSecrets(v)]);
    return Object.fromEntries(kept) as T;
  }
  return value;
}
