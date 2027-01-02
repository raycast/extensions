type Undici = typeof import("undici");
type ProxyDispatcher = InstanceType<Undici["ProxyAgent"]>;

export interface HttpFetchOptions {
  url: string;
  method?: "GET" | "POST";
  /** Sent as `Authorization: Bearer …`; a value that already starts with "Bearer " is used as is. */
  token?: string;
  headers?: Record<string, string>;
  body?: string;
  /** Limit for the whole request, reading the body included. Defaults to 10 seconds. */
  timeoutMs?: number;
  /** Message for an HTTP 401. */
  unauthorizedMessage?: string;
  /** When set, HTTP 403 responses are surfaced as an unauthorized error with this message. */
  forbiddenMessage?: string;
}

type HttpErrorKind = "unauthorized" | "network_error" | "rate_limited" | "server_error" | "unknown";

export interface HttpFetchError {
  type: HttpErrorKind;
  message: string;
  /** When the provider asked us to come back (from Retry-After), as epoch ms. */
  retryAt?: number;
}

export interface HttpFetchResult {
  data: unknown;
  error: HttpFetchError | null;
  /** HTTP status code when a response was received, undefined for transport-level failures. */
  status?: number;
  /** The parsed JSON body of a failed response, when it had one. Never put it in a message: it can echo request data. */
  errorBody?: unknown;
  /** The server's clock (the Date header), as epoch ms. */
  serverDate?: number;
}

/** The parts of a fetch Response we use; both the global and undici responses fit. */
interface ReceivedResponse {
  status: number;
  ok: boolean;
  statusText: string;
  headers: HeaderReader;
  text(): Promise<string>;
}

interface HeaderReader {
  get(name: string): string | null;
}

interface OutgoingRequest {
  method: string;
  headers: Record<string, string>;
  body: string | undefined;
  signal: AbortSignal;
}

/** Cursor and Codex expect a browser user agent on their dashboard endpoints. */
const browserPlatform =
  process.platform === "win32" ? "Windows NT 10.0; Win64; x64" : "Macintosh; Intel Mac OS X 10_15_7";
export const BROWSER_USER_AGENT = `Mozilla/5.0 (${browserPlatform}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36`;

const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_UNAUTHORIZED_MESSAGE = "Authorization token expired or invalid. Please update it in extension settings.";
const RATE_LIMITED_MESSAGE = "Too many usage checks. Try again in a few minutes.";
const TIMED_OUT_MESSAGE = "Request timed out. Check your connection and refresh.";
const UNREACHABLE_MESSAGE = "Network request failed. Check your connection and credentials.";
const NOT_JSON_MESSAGE = "Unexpected response from the server.";

/** Longest wait a provider can ask for: a bad header must not silence an agent for a day. */
const RETRY_AFTER_CAP_MS = 60 * 60 * 1000;
const RETRY_AFTER_SECONDS = /^\d+(?:\.\d+)?$/;
const PROVIDER_FAULTS: ReadonlySet<number> = new Set([500, 502, 503, 504]);
const PLAIN_PROXY_VARS = ["HTTP_PROXY", "http_proxy"];
const SECURE_PROXY_VARS = ["HTTPS_PROXY", "https_proxy", ...PLAIN_PROXY_VARS];
const STANDARD_PORTS = new Map([
  ["https:", "443"],
  ["http:", "80"],
]);

export function normalizeBearerToken(token: string): string {
  const scheme = "Bearer ";
  return token.startsWith(scheme) ? token : scheme + token;
}

/** Retry-After as seconds or an HTTP date, turned into an absolute time; capped at an hour. */
export function parseRetryAfter(value: string | null | undefined, now: number = Date.now()): number | undefined {
  const header = value?.trim() ?? "";
  // An empty or unreadable header falls through to Date.parse and comes out as NaN.
  const waitMs = RETRY_AFTER_SECONDS.test(header) ? Number(header) * 1000 : Date.parse(header) - now;
  if (!Number.isFinite(waitMs) || waitMs <= 0) return undefined;
  return now + Math.min(waitMs, RETRY_AFTER_CAP_MS);
}

/** GitHub and others answer a rate limit with 403 plus rate-limit headers, not 429. */
export function isRateLimitedForbidden(headers: HeaderReader): boolean {
  const quotaSpent = headers.get("x-ratelimit-remaining") === "0";
  const askedToWait = (headers.get("retry-after") ?? "") !== "";
  return quotaSpent || askedToWait;
}

// ---------------------------------------------------------------------------------------------
// Proxy selection (HTTPS_PROXY / HTTP_PROXY / NO_PROXY), with undici loaded only when needed.
// ---------------------------------------------------------------------------------------------

let undiciLoading: Promise<Undici> | undefined;
const dispatcherByProxy = new Map<string, ProxyDispatcher>();

function undici(): Promise<Undici> {
  undiciLoading ??= import("undici");
  return undiciLoading;
}

/** The first of the named variables that is set to something non-empty. */
function firstEnv(names: readonly string[]): string | undefined {
  return names.map((name) => process.env[name]).find((value) => Boolean(value));
}

interface BypassRule {
  domain: string;
  port?: string;
}

/** "host", ".domain", "host:port", "[v6]" or "[v6]:port"; an unbracketed v6 address has no port. */
function splitHostPort(entry: string): BypassRule {
  const close = entry.startsWith("[") ? entry.indexOf("]") : -1;
  if (close >= 0) {
    const after = entry.slice(close + 1);
    return { domain: entry.slice(1, close), port: after.startsWith(":") ? after.slice(1) : undefined };
  }
  const pieces = entry.split(":");
  return pieces.length === 2 ? { domain: pieces[0], port: pieces[1] } : { domain: entry };
}

function toBypassRule(entry: string): BypassRule {
  const { domain, port } = splitHostPort(entry);
  return { domain: domain.replace(/^\./, ""), port };
}

function ruleCovers(rule: BypassRule, hostname: string, port: string | undefined): boolean {
  if (rule.port && rule.port !== port) return false;
  return hostname === rule.domain || hostname.endsWith(`.${rule.domain}`);
}

function bypassesProxy(hostname: string, port: string | undefined): boolean {
  const list = firstEnv(["NO_PROXY", "no_proxy"]);
  if (!list) return false;
  const host = hostname.toLowerCase();
  return list
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry !== "")
    .some((entry) => entry === "*" || ruleCovers(toBypassRule(entry), host, port));
}

function configuredProxy(protocol: string): string | undefined {
  const candidate = firstEnv(protocol === "https:" ? SECURE_PROXY_VARS : PLAIN_PROXY_VARS)?.trim();
  return candidate && /^https?:\/\//i.test(candidate) ? candidate : undefined;
}

/** The proxy to send `url` through, or undefined to connect directly. */
function proxyFor(url: string): string | undefined {
  let target: URL;
  try {
    target = new URL(url);
  } catch {
    return undefined;
  }
  const port = target.port || STANDARD_PORTS.get(target.protocol);
  return bypassesProxy(target.hostname, port) ? undefined : configuredProxy(target.protocol);
}

async function dispatcherFor(proxy: string): Promise<ProxyDispatcher> {
  const known = dispatcherByProxy.get(proxy);
  if (known) return known;
  const { ProxyAgent } = await undici();
  const created = new ProxyAgent(proxy);
  dispatcherByProxy.set(proxy, created);
  return created;
}

async function send(url: string, request: OutgoingRequest): Promise<ReceivedResponse> {
  const proxy = proxyFor(url);
  if (!proxy) return fetch(url, request);
  const { fetch: fetchViaProxy } = await undici();
  return fetchViaProxy(url, { ...request, dispatcher: await dispatcherFor(proxy) });
}

// ---------------------------------------------------------------------------------------------
// Turning a response into a result.
// ---------------------------------------------------------------------------------------------

function parseJson(text: string): { value: unknown } | undefined {
  try {
    return { value: JSON.parse(text) };
  } catch {
    return undefined;
  }
}

/** A failed response's JSON body, if it has one; anything else (or a stalled body) reads as undefined. */
async function readErrorBody(response: ReceivedResponse): Promise<unknown> {
  try {
    return parseJson(await response.text())?.value;
  } catch {
    return undefined;
  }
}

function serverClock(headers: HeaderReader): number | undefined {
  return Date.parse(headers.get("date") ?? "") || undefined;
}

function describeFailure(
  response: ReceivedResponse,
  unauthorizedMessage: string,
  forbiddenMessage: string | undefined,
): HttpFetchError | null {
  const { status } = response;
  if (status === 401) return { type: "unauthorized", message: unauthorizedMessage };
  const rateLimited = status === 429 || (status === 403 && isRateLimitedForbidden(response.headers));
  if (rateLimited) return { type: "rate_limited", message: RATE_LIMITED_MESSAGE };
  if (status === 403 && forbiddenMessage) return { type: "unauthorized", message: forbiddenMessage };
  if (PROVIDER_FAULTS.has(status)) {
    return { type: "server_error", message: `The provider had a problem (HTTP ${status}). Try again later.` };
  }
  if (response.ok) return null;
  return { type: "unknown", message: `HTTP ${status}: ${response.statusText}` };
}

async function toResult(response: ReceivedResponse, options: HttpFetchOptions): Promise<HttpFetchResult> {
  const { status, headers } = response;
  const serverDate = serverClock(headers);
  const unauthorizedMessage = options.unauthorizedMessage ?? DEFAULT_UNAUTHORIZED_MESSAGE;
  const failure = describeFailure(response, unauthorizedMessage, options.forbiddenMessage);

  if (failure) {
    const retryAt = parseRetryAfter(headers.get("retry-after"));
    const error = retryAt ? { ...failure, retryAt } : failure;
    return { data: null, error, status, errorBody: await readErrorBody(response), serverDate };
  }

  const parsed = parseJson(await response.text());
  if (parsed) return { data: parsed.value, error: null, status, serverDate };
  // A 200 that isn't JSON (a captive portal or proxy page) is not a network blip: don't hide it.
  return { data: null, error: { type: "unknown", message: NOT_JSON_MESSAGE }, status: 200 };
}

/** Never echo the thrown error: an invalid-header error can quote the whole Cookie or Authorization value. */
function transportFailure(thrown: unknown): HttpFetchResult {
  const timedOut = thrown instanceof Error && thrown.name === "AbortError";
  return { data: null, error: { type: "network_error", message: timedOut ? TIMED_OUT_MESSAGE : UNREACHABLE_MESSAGE } };
}

export async function httpFetch(options: HttpFetchOptions): Promise<HttpFetchResult> {
  const deadline = new AbortController();
  const timer = setTimeout(() => deadline.abort(), options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const headers = { ...options.headers };
  if (options.token) headers.Authorization = normalizeBearerToken(options.token);

  try {
    const response = await send(options.url, {
      method: options.method ?? "GET",
      headers,
      body: options.body,
      signal: deadline.signal,
    });
    // Awaited inside the try so the deadline also covers reading the body.
    return await toResult(response, options);
  } catch (thrown) {
    return transportFailure(thrown);
  } finally {
    clearTimeout(timer);
  }
}
