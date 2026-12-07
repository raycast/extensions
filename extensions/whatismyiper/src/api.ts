import { getPreferenceValues } from "@raycast/api";
import https from "node:https";
import { DnsResult, IpRecord, RdapResult, AsnSummary, Family } from "./types";

export const SITE = "https://whatismyiper.com";
const HOST = "whatismyiper.com";
const TIMEOUT_MS = 10_000;
const USER_AGENT = "whatismyiper-raycast/1.0";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

function apiKey(): string | undefined {
  const key = getPreferenceValues<Preferences>().apiKey?.trim();
  return key ? key : undefined;
}

// node:https rather than fetch, so a request can be pinned to IPv4 or IPv6.
// That is how "My IP Address" shows both of the Mac's public addresses.
function request(path: string, options: { family?: Family; accept?: string } = {}): Promise<string> {
  const headers: Record<string, string> = {
    Accept: options.accept ?? "application/json",
    "User-Agent": USER_AGENT,
  };
  const key = apiKey();
  if (key) headers.Authorization = `Bearer ${key}`;

  return new Promise((resolve, reject) => {
    const req = https.request(
      { host: HOST, path, method: "GET", headers, family: options.family, timeout: TIMEOUT_MS },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => {
          const body = Buffer.concat(chunks).toString("utf8");
          const status = res.statusCode ?? 0;
          if (status >= 200 && status < 300) resolve(body);
          else reject(new ApiError(errorMessage(status, body), status));
        });
        res.on("error", reject);
      },
    );
    req.on("timeout", () => req.destroy(new Error("whatismyiper.com did not answer in time.")));
    req.on("error", reject);
    req.end();
  });
}

export function errorMessage(status: number, body: string): string {
  if (status === 429) {
    return apiKey()
      ? "This API key has used its quota. See your usage at whatismyiper.com/api."
      : "Rate limit reached (60 requests a minute without a key). Add a free API key in the extension preferences.";
  }
  if (status === 401) return "That API key is not active. Check it in the extension preferences.";
  try {
    const problem = JSON.parse(body) as { detail?: string; title?: string };
    if (problem.detail) return problem.detail;
    if (problem.title) return problem.title;
  } catch {
    // Not a problem document.
  }
  return `whatismyiper.com answered with HTTP ${status}.`;
}

async function getJson<T>(path: string, family?: Family): Promise<T> {
  return JSON.parse(await request(path, { family })) as T;
}

/** The caller's own address, with location and privacy list checks. */
export function myIp(family?: Family): Promise<IpRecord> {
  return getJson<IpRecord>("/api/v1/ip", family);
}

/** The caller's own address as plain text: the cheapest call, used for copying. */
export async function myIpText(): Promise<string> {
  return (await request("/api/ip", { accept: "text/plain" })).trim();
}

export function lookupIp(ip: string): Promise<IpRecord> {
  return getJson<IpRecord>(`/api/v1/ip/${encodeURIComponent(ip)}`);
}

export function lookupAsn(asn: string): Promise<AsnSummary> {
  return getJson<AsnSummary>(`/api/v1/asn/${encodeURIComponent(asn)}`);
}

export function lookupDns(name: string, type: string, resolver = "cloudflare"): Promise<DnsResult> {
  const query = new URLSearchParams({ name, type, resolver });
  return getJson<DnsResult>(`/api/v1/dns?${query}`);
}

export function reverseDns(ip: string): Promise<DnsResult> {
  return getJson<DnsResult>(`/api/v1/reverse-dns/${encodeURIComponent(ip)}`);
}

export function lookupWhois(query: string): Promise<RdapResult> {
  return getJson<RdapResult>(`/api/v1/rdap/${encodeURIComponent(query)}`);
}

export const links = {
  ip: (ip: string) => `${SITE}/ip/${encodeURIComponent(ip)}`,
  asn: (asn: number | string) => `${SITE}/asn/${encodeURIComponent(String(asn))}`,
  dns: (name: string, type: string) => `${SITE}/dns/${encodeURIComponent(name)}?type=${encodeURIComponent(type)}`,
  whois: (query: string) => `${SITE}/whois/${encodeURIComponent(query)}`,
  api: `${SITE}/api`,
  home: SITE,
};
