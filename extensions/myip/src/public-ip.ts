import { execFile, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { promisify } from "node:util";
import { networkInterfaces } from "node:os";
import nodeFetch from "node-fetch";
import { HttpsProxyAgent } from "https-proxy-agent";
import { SocksProxyAgent } from "socks-proxy-agent";
import { getProxyForUrl } from "proxy-from-env";
import { Agent as HttpsAgent } from "node:https";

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

export const SUCCESS_TTL_MS = 15 * 60 * 1000;
export const FAILURE_TTL_MS = 60 * 1000;
const REQUEST_TIMEOUT_MS = 5_000;
const execFileAsync = promisify(execFile);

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
    /* Raycast's standard proxy support remains available. */
  }
  macProxySnapshot = { at: Date.now(), value };
  return value;
}

/** Respect configured HTTPS proxy and explicit domain exceptions in macOS. */
export function macProxyForUrl(url: string, config: string): string | undefined {
  const setting = (key: string) => config.match(new RegExp(`^\\s*${key}\\s*:\\s*(.+)$`, "m"))?.[1].trim();
  if (setting("HTTPSEnable") !== "1") return undefined;
  const host = setting("HTTPSProxy");
  const port = Number(setting("HTTPSPort"));
  if (!host || !Number.isInteger(port) || port < 1 || port > 65535) return undefined;
  const hostname = new URL(url).hostname.toLowerCase();
  const exceptions = config.match(/ExceptionsList\s*:\s*<array>\s*\{([\s\S]*?)\}/)?.[1] ?? "";
  for (const line of exceptions.split("\n")) {
    const pattern = line
      .match(/^\s*\d+\s*:\s*(.+)$/)?.[1]
      .trim()
      .toLowerCase();
    if (!pattern) continue;
    if (pattern === "*" || hostname === pattern || (pattern.startsWith("*.") && hostname.endsWith(pattern.slice(1))))
      return "";
  }
  return `http://${host.includes(":") && !host.startsWith("[") ? `[${host}]` : host}:${port}`;
}

function agentForProxy(proxy: string | undefined) {
  if (proxy === undefined) return undefined;
  if (proxy === "") return new HttpsAgent();
  const protocol = new URL(proxy).protocol;
  if (protocol === "http:" || protocol === "https:") return new HttpsProxyAgent(proxy);
  if (["socks:", "socks4:", "socks4a:", "socks5:", "socks5h:"].includes(protocol)) return new SocksProxyAgent(proxy);
  throw new Error("Unsupported proxy protocol");
}

function defaultFetch(url: string, options: RequestOptions) {
  // Prefer explicit environment configuration, including NO_PROXY. If the app
  // was opened from Finder, shell proxy variables may not be inherited.
  const hasEnvironmentProxy = PROXY_ENV_KEYS.some(
    (key) => !key.toLowerCase().includes("no_proxy") && Boolean(process.env[key]),
  );
  const proxy = hasEnvironmentProxy ? getProxyForUrl(url) : macProxyForUrl(url, readMacProxy());
  // With no explicit route, node-fetch is supported by Raycast's system proxy integration.
  return nodeFetch(url, { ...options, agent: agentForProxy(proxy), size: 16 * 1024 });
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

async function fetchDirect(url: string, family: AddressFamily): Promise<string> {
  // --disable ignores curlrc, which could silently add redirects or other options.
  const { stdout } = await execFileAsync(
    process.platform === "win32" ? "curl.exe" : "curl",
    [
      "--disable",
      "--globoff",
      "--silent",
      "--show-error",
      "--fail",
      "--noproxy",
      "*",
      "--proto",
      "=https",
      "--max-time",
      String(REQUEST_TIMEOUT_MS / 1000),
      family === "ipv4" ? "-4" : "-6",
      "--",
      url,
    ],
    { timeout: REQUEST_TIMEOUT_MS + 1_000, maxBuffer: 16 * 1024 },
  );
  return stdout;
}

type RequestOptions = { signal: AbortSignal; redirect: "error"; headers: Record<string, string> };
type Fetcher = (
  url: string,
  options: RequestOptions,
) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>;
interface Transport {
  fetcher?: Fetcher;
  direct?: (url: string, family: AddressFamily) => Promise<string>;
}

/** One selected provider, no cross-provider fallback and no redirects. */
export async function fetchPublicAddress(
  family: AddressFamily,
  provider: Provider,
  direct: boolean,
  transport: Transport = {},
  custom?: CustomEndpoints,
): Promise<string | undefined> {
  const url = endpointFor(family, provider, custom);
  if (!url) return undefined;
  if (direct) return parseAddress(await (transport.direct ?? fetchDirect)(url, family), family, provider);
  const response = await (transport.fetcher ?? defaultFetch)(url, {
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    redirect: "error",
    headers: { "User-Agent": "raycast-myip/1.0" },
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return parseAddress(await response.text(), family, provider);
}

/** IP details are fetched only after the user explicitly opens IP Lookup. */
export async function fetchIpDetails(ip: string, fetcher: Fetcher = defaultFetch): Promise<Record<string, unknown>> {
  if (!isIP(ip)) throw new Error("Invalid IP address.");
  const rateLimitMessage = "ipapi.co rate limit reached. Wait a while before retrying.";
  let response: Awaited<ReturnType<Fetcher>>;
  try {
    response = await fetcher(`https://ipapi.co/${encodeURIComponent(ip)}/json/`, {
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      redirect: "error",
      headers: { "User-Agent": "raycast-myip/1.0" },
    });
  } catch {
    throw new Error("Could not connect to ipapi.co. Check your connection and try again.");
  }
  if (response.status === 429) throw new Error(rateLimitMessage);
  if (!response.ok) throw new Error(`ipapi.co returned HTTP ${response.status}. Try again later.`);
  let data: unknown;
  try {
    data = JSON.parse(await response.text());
  } catch {
    throw new Error("ipapi.co returned an invalid response. Try again later.");
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    throw new Error("ipapi.co returned an invalid response. Try again later.");
  }
  const details = data as Record<string, unknown>;
  if (details.error && details.reason === "RateLimited") throw new Error(rateLimitMessage);
  if (details.error || typeof details.ip !== "string" || !isIP(details.ip)) {
    throw new Error("IP details from ipapi.co are unavailable. Try again later.");
  }
  return details;
}

export interface Storage {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string): Promise<void>;
}
export interface AddressResult {
  fingerprint: string;
  provider: Provider;
  direct: boolean;
  fetchedAt: number;
  address?: string;
  status: "ok" | "unavailable" | "unsupported";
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

interface ReadOptions {
  provider: Provider;
  direct: boolean;
  fingerprint: string;
  storage: Storage;
  force?: boolean;
  now?: () => number;
  custom?: CustomEndpoints;
  query?: (family: AddressFamily, provider: Provider, direct: boolean) => Promise<string | undefined>;
}

// Separate keys prevent one concurrent family from overwriting the other; the
// fingerprint stored with the value invalidates results when adapters change.
export async function readPublicAddress(family: AddressFamily, options: ReadOptions): Promise<AddressResult> {
  const { provider, direct, fingerprint: network, custom, storage, force = false, now = Date.now, query } = options;
  const fingerprint = queryFingerprint(network, provider, custom);
  const key = `public-ip-v3/${provider}/${direct ? "direct" : "default"}/${family}`;
  const scope = { provider, direct, fingerprint };
  if (!endpointFor(family, provider, custom)) return { ...scope, fetchedAt: now(), status: "unsupported" };
  if (!force) {
    try {
      const raw = await storage.get(key);
      const cached: AddressResult | undefined = raw ? JSON.parse(raw) : undefined;
      if (
        cached &&
        cached.provider === provider &&
        cached.direct === direct &&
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
    address = query
      ? await query(family, provider, direct)
      : await fetchPublicAddress(family, provider, direct, {}, custom);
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
