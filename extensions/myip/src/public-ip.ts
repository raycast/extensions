import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { networkInterfaces } from "node:os";
import nodeFetch from "node-fetch";

export type AddressFamily = "ipv4" | "ipv6";
export type Provider = "ipify" | "ipip" | "custom";
export type CustomEndpoints = Partial<Record<AddressFamily, string>>;
const ENDPOINTS: Record<Provider, Partial<Record<AddressFamily, string>>> = {
  ipify: { ipv4: "https://api.ipify.org", ipv6: "https://api6.ipify.org" },
  ipip: { ipv4: "https://myip.ipip.net" },
  custom: {},
};

/** Custom endpoints are explicitly entered by the user. HTTPS, no embedded credentials or fragment. */
export function validateCustomEndpoint(value: unknown): string | undefined {
  if (typeof value !== "string" || !value.trim() || !/^https:\/\//i.test(value.trim())) return undefined;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" || !url.hostname || url.username || url.password || url.hash) return undefined;
    return url.href;
  } catch {
    return undefined;
  }
}

function endpointFor(family: AddressFamily, provider: Provider, custom?: CustomEndpoints): string | undefined {
  return provider === "custom" ? validateCustomEndpoint(custom?.[family]) : ENDPOINTS[provider][family];
}

/** Scope cached values to both network and custom URL; never store the raw URL in the key. */
export function queryFingerprint(network: string, provider: Provider, custom?: CustomEndpoints): string {
  if (provider !== "custom") return network;
  return createHash("sha256")
    .update(JSON.stringify([network, validateCustomEndpoint(custom?.ipv4), validateCustomEndpoint(custom?.ipv6)]))
    .digest("hex");
}

/** A refresh request may bypass cache once per family, only for the selected scope. */
export function createRefreshGate() {
  let request: { scope: string; generation: number; consumed: Set<AddressFamily> } | undefined;
  return {
    issue(scope: string, generation: number) {
      request = { scope, generation, consumed: new Set() };
    },
    consume(scope: string, generation: number, family: AddressFamily): boolean {
      if (request?.scope !== scope || request.generation !== generation || request.consumed.has(family)) return false;
      request.consumed.add(family);
      return true;
    },
  };
}

export const SUCCESS_TTL_MS = 5 * 60 * 1000;
export const IP_DETAILS_TTL_MS = 15 * 60 * 1000;
export const FAILURE_TTL_MS = 60 * 1000;
const REQUEST_TIMEOUT_MS = 5_000;

const PROXY_ENV_KEYS = [
  "HTTP_PROXY",
  "HTTPS_PROXY",
  "ALL_PROXY",
  "NO_PROXY",
  "http_proxy",
  "https_proxy",
  "all_proxy",
  "no_proxy",
];
let macProxySnapshot = { at: 0, value: "" };
function readMacProxy(): string {
  if (process.platform !== "darwin") return "";
  if (Date.now() - macProxySnapshot.at < 1000) return macProxySnapshot.value;
  let value = "";
  try {
    value = execFileSync("/usr/sbin/scutil", ["--proxy"], { encoding: "utf8", timeout: 1000, maxBuffer: 16 * 1024 });
  } catch {
    /* An unavailable proxy snapshot must not block address lookup. */
  }
  macProxySnapshot = { at: Date.now(), value };
  return value;
}

/** Let Raycast's supported networking library honor its own proxy preference. */
function defaultFetch(url: string, options: RequestOptions) {
  return nodeFetch(url, { ...options, size: 16 * 1024 });
}

export function networkFingerprint(): string {
  // Include all non-loopback addresses, including VPN and IPv6-only adapters.
  const addresses = Object.entries(networkInterfaces())
    .flatMap(([name, addresses]) =>
      (addresses ?? [])
        .filter((address) => !address.internal)
        .map((address) => `${name}|${address.family}|${address.address}`),
    )
    .sort()
    .join(",");
  // Hash interface and proxy-environment information rather than persisting raw addresses or proxy credentials.
  const proxy = PROXY_ENV_KEYS.map((key) => process.env[key] ?? "");
  return createHash("sha256")
    .update(JSON.stringify([addresses, proxy, readMacProxy()]))
    .digest("hex");
}

function parseAddress(text: string, family: AddressFamily, provider: Provider): string {
  const trimmed = text.trim();
  // IPIP emits a labelled text response rather than a bare IP address.
  let value =
    provider === "ipip" ? (trimmed.match(/(?:^|\s)(?:当前\s*IP|IP)\s*[：:]\s*([\d.]+)/i)?.[1] ?? trimmed) : trimmed;
  if (provider === "custom" && trimmed.startsWith("{")) {
    try {
      const obj = JSON.parse(trimmed) as { ip?: unknown };
      if (typeof obj.ip === "string") value = obj.ip.trim();
    } catch {
      /* Invalid JSON fails normal address validation. */
    }
  }
  if (isIP(value) !== (family === "ipv4" ? 4 : 6)) {
    throw new Error(`Invalid ${family.toUpperCase()} response`);
  }
  return value;
}

type RequestOptions = { signal: AbortSignal; redirect: "error"; headers: Record<string, string> };
type Fetcher = (
  url: string,
  options: RequestOptions,
) => Promise<{ ok: boolean; status: number; headers?: { get(name: string): string | null }; text(): Promise<string> }>;
/** One selected provider, no cross-provider fallback and no redirects. */
export async function fetchPublicAddress(
  family: AddressFamily,
  provider: Provider,
  fetcher: Fetcher = defaultFetch,
  custom?: CustomEndpoints,
): Promise<string | undefined> {
  const url = endpointFor(family, provider, custom);
  if (!url) return undefined;
  const response = await fetcher(url, {
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    redirect: "error",
    headers: { "User-Agent": "raycast-myip/1.0" },
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return parseAddress(await response.text(), family, provider);
}

export const IP_DETAILS_SOURCE = "ipwho.is";
export const IP_DETAILS_SOURCE_URL = "https://ipwhois.io/documentation";
const IP_DETAILS_API_URL = "https://ipwho.is/";

const IP_DETAIL_FIELDS = {
  Network: {
    ip: "IP Address",
    version: "IP Version",
    asn: "ASN",
    org: "Organization",
    isp: "ISP",
    domain: "AS Domain",
  },
  Location: {
    country_name: "Country",
    country_code: "Country Code",
    region: "Region",
    city: "City",
    timezone: "Time Zone",
    utc_offset: "UTC Offset",
  },
  Additional: {
    postal: "Postal Code",
    latitude: "Latitude",
    longitude: "Longitude",
  },
};

function isDetailValue(key: string, value: unknown): value is string | number {
  return key === "latitude" || key === "longitude"
    ? typeof value === "number" && Number.isFinite(value)
    : typeof value === "string" && value.trim() !== "";
}

export function ipDetailSections(details: Record<string, unknown>) {
  return Object.entries(IP_DETAIL_FIELDS)
    .map(([title, fields]) => ({
      title,
      items: Object.entries(fields).flatMap(([key, label]) => {
        const value = details[key];
        return isDetailValue(key, value) ? [{ key, label, value: String(value) }] : [];
      }),
    }))
    .filter((section) => section.items.length);
}

function normalizeIp(ip: unknown): string | undefined {
  if (typeof ip !== "string") return undefined;
  const family = isIP(ip);
  if (family === 4) return ip;
  if (family !== 6) return undefined;
  try {
    return new URL(`https://[${ip}]/`).hostname.slice(1, -1);
  } catch {
    return undefined;
  }
}

function asRecord(data: unknown): Record<string, unknown> | undefined {
  return typeof data === "object" && data !== null && !Array.isArray(data)
    ? (data as Record<string, unknown>)
    : undefined;
}

function validateDetails(data: unknown, target: string): Record<string, unknown> {
  const details = asRecord(data);
  if (!details) throw new Error("ipwho.is returned an invalid response. Try again later.");
  if (normalizeIp(details.ip) !== target) throw new Error("ipwho.is response does not match the selected IP address.");
  return details;
}

function selectDetails(details: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.values(IP_DETAIL_FIELDS).flatMap((fields) =>
      Object.keys(fields).flatMap((key) => {
        const value = details[key];
        return isDetailValue(key, value) ? [[key, value]] : [];
      }),
    ),
  );
}

// Keep the view model independent of the provider's nested response.
function parseIpWhoisDetails(data: unknown, target: string): Record<string, unknown> {
  const raw = asRecord(data);
  if (!raw || typeof raw.success !== "boolean") {
    throw new Error("ipwho.is returned an invalid response. Try again later.");
  }
  if (!raw.success) {
    if (raw.message === "Reserved range") throw new Error("IP details are unavailable for reserved IP addresses.");
    if (raw.message === "Invalid IP address") throw new Error("Invalid IP address.");
    throw new Error("IP details from ipwho.is are unavailable. Try again later.");
  }
  validateDetails(raw, target);
  const connection = asRecord(raw.connection);
  const timezone = asRecord(raw.timezone);
  const asn = connection?.asn;
  return selectDetails({
    ip: target,
    version: isIP(target) === 4 ? "IPv4" : "IPv6",
    asn: typeof asn === "number" && Number.isSafeInteger(asn) && asn > 0 ? `AS${asn}` : undefined,
    org: connection?.org,
    isp: connection?.isp,
    domain: connection?.domain,
    country_name: raw.country,
    country_code: raw.country_code,
    region: raw.region,
    city: raw.city,
    timezone: timezone?.id,
    utc_offset: timezone?.utc,
    postal: raw.postal,
    latitude: raw.latitude,
    longitude: raw.longitude,
  });
}

const IP_DETAILS_RESPONSE_FIELDS = [
  "ip",
  "success",
  "message",
  "type",
  "country",
  "country_code",
  "region",
  "city",
  "postal",
  "latitude",
  "longitude",
  "connection.asn",
  "connection.org",
  "connection.isp",
  "connection.domain",
  "timezone.id",
  "timezone.utc",
].join(",");

class IpDetailsRateLimitError extends Error {
  readonly retryAt: number;

  constructor(retryAt: number, now: number) {
    const minutes = Math.max(1, Math.ceil((retryAt - now) / 60_000));
    const duration =
      minutes >= 60
        ? Math.ceil(minutes / 60) + (minutes === 60 ? " hour" : " hours")
        : minutes + (minutes === 1 ? " minute" : " minutes");
    super("ipwho.is rate limit reached. Retry in about " + duration + ".");
    this.retryAt = retryAt;
  }
}

function retryAtFor(header: string | null | undefined, now: number) {
  const value = header?.trim();
  if (value && /^\d+$/.test(value)) {
    const at = now + Number(value) * 1000;
    if (Number.isFinite(at)) return Math.max(now + 1000, at);
  }
  if (value) {
    const at = Date.parse(value);
    if (Number.isFinite(at) && at > now) return at;
  }
  return now + 60 * 60 * 1000;
}

/** IP details are fetched only after the user explicitly opens IP Lookup. */
export async function fetchIpDetails(
  ip: string,
  fetcher: Fetcher = defaultFetch,
  now = Date.now,
): Promise<Record<string, unknown>> {
  const target = normalizeIp(ip);
  if (!target) throw new Error("Invalid IP address.");
  let response: Awaited<ReturnType<Fetcher>>;
  try {
    const url = new URL(IP_DETAILS_API_URL + target);
    url.searchParams.set("fields", IP_DETAILS_RESPONSE_FIELDS);
    response = await fetcher(url.href, {
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      redirect: "error",
      headers: { "User-Agent": "raycast-myip/1.0" },
    });
  } catch {
    throw new Error("Could not connect to ipwho.is. Check your connection and try again.");
  }
  const limited = () => {
    const time = now();
    return new IpDetailsRateLimitError(retryAtFor(response.headers?.get("retry-after"), time), time);
  };
  if (response.status === 429) throw limited();
  if (!response.ok) throw new Error(`ipwho.is returned HTTP ${response.status}. Try again later.`);
  let data: unknown;
  try {
    data = JSON.parse(await response.text());
  } catch {
    throw new Error("ipwho.is returned an invalid response. Try again later.");
  }
  const raw = asRecord(data);
  if (raw?.success === false && raw.message === "Rate limit exceeded") throw limited();
  return parseIpWhoisDetails(data, target);
}

interface IpDetailsOptions {
  storage: Storage;
  force?: boolean;
  now?: () => number;
  query?: (ip: string) => Promise<Record<string, unknown>>;
}

interface CachedIpDetails {
  target: string;
  fetchedAt: number;
  details: Record<string, unknown>;
}

const DETAILS_CACHE_KEY = "ip-details-v2/ipwho.is/success";
const DETAILS_RATE_LIMIT_KEY = "ip-details-v2/ipwho.is/retry-at";

/** Small local cache, only for explicit lookups; preserve no extra provider fields and respect Retry-After. */
export async function readIpDetails(ip: string, options: IpDetailsOptions): Promise<Record<string, unknown>> {
  const target = normalizeIp(ip);
  if (!target) throw new Error("Invalid IP address.");
  const { storage, force = false, now = Date.now, query } = options;
  let entries: CachedIpDetails[] = [];
  try {
    const raw: unknown = JSON.parse((await storage.get(DETAILS_CACHE_KEY)) ?? "[]");
    if (Array.isArray(raw)) {
      entries = raw.filter((entry): entry is CachedIpDetails =>
        Boolean(
          entry &&
          typeof entry.target === "string" &&
          typeof entry.fetchedAt === "number" &&
          entry.fetchedAt <= now() &&
          now() - entry.fetchedAt < IP_DETAILS_TTL_MS &&
          normalizeIp(entry.details?.ip) === entry.target,
        ),
      );
    }
  } catch {
    // A corrupt or inaccessible cache does not block an explicit lookup.
  }
  const cached = entries.find((entry) => entry.target === target);
  if (!force && cached) return selectDetails(cached.details);

  let retryAt = 0;
  try {
    retryAt = Number(await storage.get(DETAILS_RATE_LIMIT_KEY));
  } catch {
    // The rate limit response is still handled if storage is unavailable.
  }
  if (Number.isFinite(retryAt) && retryAt > now()) throw new IpDetailsRateLimitError(retryAt, now());

  try {
    const details = validateDetails(await (query ? query(target) : fetchIpDetails(target, undefined, now)), target);
    const selected = selectDetails(details);
    try {
      await storage.set(
        DETAILS_CACHE_KEY,
        JSON.stringify(
          [
            { target, fetchedAt: now(), details: selected },
            ...entries.filter((entry) => entry.target !== target),
          ].slice(0, 8),
        ),
      );
    } catch {
      // A storage failure does not hide a successful result.
    }
    return selected;
  } catch (error) {
    if (error instanceof IpDetailsRateLimitError) {
      try {
        await storage.set(DETAILS_RATE_LIMIT_KEY, String(error.retryAt));
      } catch {
        // Retain the real rate-limit error even if storage is unavailable.
      }
    }
    throw error;
  }
}

export interface Storage {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string): Promise<void>;
}
export interface AddressResult {
  fingerprint: string;
  provider: Provider;
  fetchedAt: number;
  address?: string;
  status: "ok" | "unavailable" | "unsupported";
}
/** A menu title may retain the last successful value only for the same scope during refresh. */
export function publicMenuAddress(
  result: (AddressResult & { generation: number }) | undefined,
  provider: Provider,
  fingerprint: string,
  generation: number,
  pending: boolean,
): string | undefined {
  if (result?.status !== "ok" || result.provider !== provider || result.fingerprint !== fingerprint) return undefined;
  if (result.generation === generation || (pending && result.generation < generation)) return result.address;
  return undefined;
}

/** Distinguish a provider limitation from a network/query failure. */
export function publicAddressStatus(
  family: AddressFamily,
  provider: Provider,
  custom?: CustomEndpoints,
  result?: Pick<AddressResult, "status" | "address">,
): string {
  if (result?.address) return result.address;
  if (!endpointFor(family, provider, custom)) {
    if (provider === "custom") return `Custom ${family === "ipv4" ? "IPv4" : "IPv6"} URL not configured`;
    return `Not supported by ${provider.toUpperCase()}`;
  }
  return result?.status === "unavailable" ? "Unavailable" : "Fetching…";
}

/** An unavailable optional family alone is not a failed public IP lookup. */
export function publicLookupFailed(
  ipv4?: Pick<AddressResult, "status">,
  ipv6?: Pick<AddressResult, "status">,
): boolean {
  return Boolean(
    ipv4 &&
    ipv6 &&
    ipv4.status !== "ok" &&
    ipv6.status !== "ok" &&
    (ipv4.status === "unavailable" || ipv6.status === "unavailable"),
  );
}

export const PUBLIC_IP_FAILURE_MESSAGE =
  "Couldn't get your public IP. Try another IP service in the extension settings.";

/** Feedback is shown for user-initiated refreshes only, never for background runs. */
export function publicRefreshFeedback(
  selected: string,
  ipv4: { address?: string; status: string },
  ipv6: { address?: string; status: string },
): { success: boolean; message: string } {
  const family = selected === "Public IPv4" ? ipv4 : selected === "Public IPv6" ? ipv6 : undefined;
  if (family?.address || (!family && (ipv4.address || ipv6.address))) {
    return { success: true, message: "Public IP refreshed" };
  }
  if (family && (family.status.startsWith("Not supported") || family.status.includes("not configured"))) {
    return { success: false, message: `${selected}: ${family.status}` };
  }
  return {
    success: false,
    message: family
      ? `Couldn't refresh ${selected}. Try another IP service in the extension settings.`
      : PUBLIC_IP_FAILURE_MESSAGE,
  };
}

interface ReadOptions {
  provider: Provider;
  fingerprint: string;
  storage: Storage;
  force?: boolean;
  now?: () => number;
  custom?: CustomEndpoints;
  query?: (family: AddressFamily, provider: Provider) => Promise<string | undefined>;
}

// Separate keys prevent one concurrent family from overwriting the other; the
// fingerprint stored with the value invalidates results when adapters change.
export async function readPublicAddress(family: AddressFamily, options: ReadOptions): Promise<AddressResult> {
  const { provider, fingerprint: network, custom, storage, force = false, now = Date.now, query } = options;
  const fingerprint = queryFingerprint(network, provider, custom);
  const key = `public-ip-v5/${provider}/${family}`;
  const scope = { provider, fingerprint };
  if (!endpointFor(family, provider, custom)) return { ...scope, fetchedAt: now(), status: "unsupported" };
  if (!force) {
    try {
      const raw = await storage.get(key);
      const cached: AddressResult | undefined = raw ? JSON.parse(raw) : undefined;
      if (
        cached &&
        cached.provider === provider &&
        cached.fingerprint === fingerprint &&
        now() >= cached.fetchedAt &&
        ((cached.status === "ok" &&
          cached.address &&
          isIP(cached.address) === (family === "ipv4" ? 4 : 6) &&
          now() - cached.fetchedAt < SUCCESS_TTL_MS) ||
          (cached.status === "unavailable" && now() - cached.fetchedAt < FAILURE_TTL_MS))
      ) {
        return cached;
      }
    } catch {
      // A storage or parsing failure must not prevent a normal query.
    }
  }
  let address: string | undefined;
  try {
    address = query ? await query(family, provider) : await fetchPublicAddress(family, provider, undefined, custom);
  } catch {
    // IPv4 and IPv6 failures are independent; briefly cache negatives.
  }
  const result: AddressResult = { ...scope, address, fetchedAt: now(), status: address ? "ok" : "unavailable" };
  try {
    await storage.set(key, JSON.stringify(result));
  } catch {
    // The current result is still useful even if disk storage is unavailable.
  }
  return result;
}
