import { LocalStorage, getPreferenceValues, openExtensionPreferences } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { createHash } from "node:crypto";
import type {
  ApplicationState,
  DirectionSummaries,
  EnqueueBatchResult,
  EnqueueFile,
  Histogram,
  Search,
  SearchResponse,
  TokenResponse,
  UserDirectory,
  UserTransfers,
} from "./types";

export type TransferKind = "downloads" | "uploads";

export class SlskdError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "SlskdError";
  }
}

const AUTH_KEY = "slskd-auth";

/** How the configured secret authenticates: as an API key, or as a password exchanged for a session token. */
type AuthMode = { mode: "apiKey" } | { mode: "token"; token: string; expires: number };

interface StoredAuth {
  /** Hash of URL, username and secret, so a change in preferences triggers detection again. */
  fingerprint: string;
  auth: AuthMode;
}

interface Credentials {
  baseUrl: string;
  username: string;
  secret: string;
}

/** The configured base URL without a trailing slash, e.g. "http://localhost:5030". */
export function getBaseUrl(): string {
  const { baseUrl } = getPreferenceValues<Preferences>();
  return baseUrl.trim().replace(/\/+$/, "");
}

/** URL of the slskd web interface, optionally pointing at a sub page such as "/downloads". */
export function webUiUrl(path = ""): string {
  return `${getBaseUrl()}${path}`;
}

function getCredentials(): Credentials {
  const { username, secret } = getPreferenceValues<Preferences>();
  // The secret is sent as entered: a password may start or end with spaces.
  return { baseUrl: getBaseUrl(), username: username.trim(), secret };
}

function fingerprint({ baseUrl, username, secret }: Credentials): string {
  return createHash("sha256").update([baseUrl, username, secret].join("\u0000")).digest("hex");
}

async function readStoredAuth(credentials: Credentials): Promise<AuthMode | undefined> {
  const raw = await LocalStorage.getItem<string>(AUTH_KEY);
  if (!raw) return undefined;
  try {
    const stored = JSON.parse(raw) as StoredAuth;
    if (stored.fingerprint !== fingerprint(credentials)) return undefined;
    if (stored.auth.mode === "token" && stored.auth.expires - 60 <= Date.now() / 1000) return undefined;
    return stored.auth;
  } catch {
    // Corrupt entry; detect again.
    return undefined;
  }
}

/**
 * fetch() that never follows redirects. A redirect usually means a login page or proxy in front of slskd;
 * following it would turn an auth failure into a "successful" HTML response.
 */
async function fetchOrThrow(url: string | URL, init: RequestInit, baseUrl: string): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url, { ...init, redirect: "manual" });
  } catch {
    throw new SlskdError(`Couldn't reach slskd at ${baseUrl}`, 0);
  }
  if (response.status >= 300 && response.status < 400) {
    const location = response.headers.get("location");
    throw new SlskdError(
      `slskd at ${baseUrl} redirected${location ? ` to ${location}` : ""}. Use the address slskd listens on, or check for a login page or proxy in front of it.`,
      response.status,
    );
  }
  return response;
}

function isJson(response: Response): boolean {
  return (response.headers.get("content-type") ?? "").toLowerCase().includes("json");
}

function unexpectedResponse(response: Response, baseUrl: string): SlskdError {
  const type = response.headers.get("content-type")?.split(";")[0] || "an unknown content type";
  return new SlskdError(
    `${baseUrl} didn't answer like slskd (HTTP ${response.status}, ${type}). Check the slskd URL, including any URL base.`,
    502,
  );
}

/**
 * Works out whether the "Password or API Key" preference holds an API key or a password.
 * First tries it as an API key on a read-only endpoint that must answer with JSON, then logs in with username
 * and password.
 */
async function detectAuth(credentials: Credentials): Promise<AuthMode> {
  const { baseUrl, username, secret } = credentials;
  const sessionUrl = `${baseUrl}/api/v0/session`;

  const probe = await fetchOrThrow(
    `${baseUrl}/api/v0/application`,
    { headers: { Accept: "application/json", "X-API-Key": secret } },
    baseUrl,
  );

  let auth: AuthMode;
  if (probe.ok) {
    // A 200 that isn't JSON comes from something other than slskd's API (e.g. a web page at that address).
    if (!isJson(probe)) throw unexpectedResponse(probe, baseUrl);
    // Also true when slskd runs with authentication disabled; the header is then ignored.
    auth = { mode: "apiKey" };
  } else if (probe.status === 404) {
    throw new SlskdError(`No slskd API found at ${baseUrl}. Check the slskd URL, including any URL base.`, 404);
  } else if (probe.status !== 401 && probe.status !== 403) {
    throw unexpectedResponse(probe, baseUrl);
  } else {
    const response = await fetchOrThrow(
      sessionUrl,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ username, password: secret }),
      },
      baseUrl,
    );
    if (response.status === 400 || response.status === 401) {
      throw new SlskdError("slskd rejected the credentials. Check your username and password, or your API key.", 401);
    }
    if (!response.ok) {
      throw new SlskdError(`Sign-in failed (${response.status}): ${await errorMessage(response)}`, response.status);
    }
    if (!isJson(response)) throw unexpectedResponse(response, baseUrl);
    const body = (await response.json()) as TokenResponse;
    if (typeof body?.token !== "string") throw unexpectedResponse(response, baseUrl);
    auth = { mode: "token", token: body.token, expires: body.expires };
  }

  const stored: StoredAuth = { fingerprint: fingerprint(credentials), auth };
  await LocalStorage.setItem(AUTH_KEY, JSON.stringify(stored));
  return auth;
}

// Commands fire several requests at once; share one detection between them.
let pendingDetection: Promise<AuthMode> | undefined;

async function resolveAuth(credentials: Credentials, force: boolean): Promise<AuthMode> {
  if (!force) {
    const stored = await readStoredAuth(credentials);
    if (stored) return stored;
  }
  pendingDetection ??= detectAuth(credentials).finally(() => {
    pendingDetection = undefined;
  });
  return pendingDetection;
}

async function authHeaders(force: boolean): Promise<Record<string, string>> {
  const credentials = getCredentials();
  const auth = await resolveAuth(credentials, force);
  return auth.mode === "apiKey" ? { "X-API-Key": credentials.secret } : { Authorization: `Bearer ${auth.token}` };
}

async function errorMessage(response: Response): Promise<string> {
  const text = await response.text().catch(() => "");
  if (!text) return response.statusText || "Unknown error";
  try {
    const json = JSON.parse(text) as unknown;
    if (typeof json === "string") return json;
    if (json && typeof json === "object") {
      const problem = json as { detail?: string; title?: string; errors?: Record<string, string[]> };
      const details = problem.errors ? Object.values(problem.errors).flat().join(" ") : undefined;
      return problem.detail || details || problem.title || text;
    }
  } catch {
    // Not JSON; use the text as is.
  }
  return text;
}

interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  query?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
  /** Status codes that are returned to the caller instead of thrown. */
  allowStatus?: number[];
}

interface RawResult<T> {
  status: number;
  data: T;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<RawResult<T>> {
  const baseUrl = getBaseUrl();
  const url = new URL(`${baseUrl}/api/v0${path}`);
  for (const [key, value] of Object.entries(options.query ?? {})) {
    if (value !== undefined) url.searchParams.set(key, String(value));
  }

  const send = async (forceAuth: boolean) => {
    const headers: Record<string, string> = { Accept: "application/json", ...(await authHeaders(forceAuth)) };
    if (options.body !== undefined) headers["Content-Type"] = "application/json";
    return fetchOrThrow(
      url,
      {
        method: options.method ?? "GET",
        headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
      },
      baseUrl,
    );
  };

  let response = await send(false);
  if (response.status === 401) {
    // The stored token or key may no longer be valid (e.g. slskd restarted with a new JWT key); detect again once.
    response = await send(true);
  }

  if (!response.ok && !options.allowStatus?.includes(response.status)) {
    if (response.status === 401) {
      throw new SlskdError("slskd rejected the credentials. Check your username and password, or your API key.", 401);
    }
    if (response.status === 403) {
      throw new SlskdError("slskd doesn't allow this account or API key to do that. It needs the readwrite role.", 403);
    }
    throw new SlskdError(await errorMessage(response), response.status);
  }

  const text = await response.text();
  if (!text) return { status: response.status, data: undefined as T };
  if (!isJson(response)) throw unexpectedResponse(response, baseUrl);
  try {
    return { status: response.status, data: JSON.parse(text) as T };
  } catch {
    throw unexpectedResponse(response, baseUrl);
  }
}

async function get<T>(path: string, query?: RequestOptions["query"]): Promise<T> {
  return (await request<T>(path, { query })).data;
}

/** GET for endpoints that return a list; anything else means the URL doesn't point at slskd's API. */
async function getList<T>(path: string, query?: RequestOptions["query"]): Promise<T[]> {
  const data = await get<unknown>(path, query);
  if (!Array.isArray(data)) {
    throw new SlskdError(`Unexpected response from slskd for ${path}. Check the slskd URL.`, 502);
  }
  return data as T[];
}

/** Shows a failure toast; for credential problems it offers a shortcut to the preferences. */
export async function showError(error: unknown, title = "Something went wrong") {
  const isAuthError = error instanceof SlskdError && (error.status === 401 || error.status === 403);
  await showFailureToast(error, {
    title,
    primaryAction: isAuthError
      ? { title: "Open Extension Preferences", onAction: openExtensionPreferences }
      : undefined,
  });
}

// ---------------------------------------------------------------------------
// Application & server
// ---------------------------------------------------------------------------

export const getApplication = () => get<ApplicationState>("/application");

export const connectServer = () => request("/server", { method: "PUT" });

export const disconnectServer = () =>
  request("/server", { method: "DELETE", body: "client disconnected from Raycast" });

// ---------------------------------------------------------------------------
// Telemetry
// ---------------------------------------------------------------------------

export const getTransferSummary = (start: Date, end: Date) =>
  get<DirectionSummaries>("/telemetry/reports/transfers/summary", {
    start: start.toISOString(),
    end: end.toISOString(),
  });

export const getTransferHistogram = (start: Date, end: Date, buckets: number) =>
  get<Histogram>("/telemetry/reports/transfers/histogram", {
    start: start.toISOString(),
    end: end.toISOString(),
    buckets,
  });

// ---------------------------------------------------------------------------
// Transfers
// ---------------------------------------------------------------------------

export const getTransfers = (kind: TransferKind) => getList<UserTransfers>(`/transfers/${kind}`);

export const cancelTransfer = (kind: TransferKind, username: string, id: string, remove: boolean) =>
  request(`/transfers/${kind}/${encodeURIComponent(username)}/${encodeURIComponent(id)}`, {
    method: "DELETE",
    query: { remove },
  });

export const clearCompletedTransfers = (kind: TransferKind) =>
  request(`/transfers/${kind}/all/completed`, { method: "DELETE" });

export interface EnqueueOutcome {
  queued: number;
  failures: { filename: string; message: string }[];
}

/** Queues files from one user. Resolves with how many were queued and which failed. */
export async function enqueueDownloads(
  username: string,
  files: EnqueueFile[],
  searchId?: string,
): Promise<EnqueueOutcome> {
  const { status, data } = await request<EnqueueBatchResult>("/transfers/downloads/batches", {
    method: "POST",
    body: { username, files: files.map(({ filename, size }) => ({ filename, size })), searchId },
    allowStatus: [404, 429],
  });
  if (status === 404) throw new SlskdError(`${username} is offline`, 404);
  if (status === 429) throw new SlskdError("slskd is busy queueing another download. Try again in a moment.", 429);
  const failures = data?.failures ?? [];
  return { queued: files.length - failures.length, failures };
}

// ---------------------------------------------------------------------------
// Searches
// ---------------------------------------------------------------------------

export const listSearches = () => getList<Search>("/searches");

export const getSearch = (id: string) => get<Search>(`/searches/${encodeURIComponent(id)}`);

export const getSearchResponses = (id: string) =>
  getList<SearchResponse>(`/searches/${encodeURIComponent(id)}/responses`);

export async function startSearch(id: string, searchText: string): Promise<Search> {
  const { status, data } = await request<Search>("/searches", {
    method: "POST",
    body: { id, searchText },
    allowStatus: [429],
  });
  if (status === 429) throw new SlskdError("slskd is still starting another search. Try again in a moment.", 429);
  return data;
}

export const stopSearch = (id: string) => request(`/searches/${encodeURIComponent(id)}`, { method: "PUT" });

export const deleteSearch = (id: string) => request(`/searches/${encodeURIComponent(id)}`, { method: "DELETE" });

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------

/**
 * Asks a peer for every file in one of its folders, since search results only list the files that matched.
 * Returns the files with full paths, like in search results.
 */
export async function getDirectoryContents(username: string, directory: string): Promise<UserDirectory> {
  const { data } = await request<UserDirectory[]>(`/users/${encodeURIComponent(username)}/directory`, {
    method: "POST",
    body: { directory },
  });
  // Some clients also send the subfolders; the requested folder always comes first.
  const root = Array.isArray(data) ? data[0] : undefined;
  if (!root) throw new SlskdError(`${username} didn't send the contents of ${directory}`, 404);
  const separator = directory.includes("/") && !directory.includes("\\") ? "/" : "\\";
  // slskd returns bare file names, so prefix the folder.
  const files = (root.files ?? []).map((file) =>
    file.filename.startsWith(directory + separator)
      ? file
      : { ...file, filename: `${directory}${separator}${file.filename}` },
  );
  return { ...root, files };
}
