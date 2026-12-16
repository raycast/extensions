import { lookupCache } from "./cache";
import { optionalCountryCode, optionalText } from "./geo";
import { requestText } from "./http";
import { IPDetails } from "./types";

// ip-api.com's free tier is HTTP-only; TLS is paid, and free HTTPS alternatives omit the
// mobile / proxy / hosting flags this detail view is built around. When the HTTP request
// fails (for example where cleartext HTTP is blocked), ipwho.is over HTTPS is the fallback. The list's city column
// uses a separate HTTPS lookup — this path is only hit when the user asks for a full record.
const FIELDS = [
  "status",
  "message",
  "query",
  "continent",
  "country",
  "countryCode",
  "region",
  "regionName",
  "city",
  "district",
  "zip",
  "lat",
  "lon",
  "timezone",
  "offset",
  "isp",
  "org",
  "as",
  "asname",
  "reverse",
  "mobile",
  "proxy",
  "hosting",
].join(",");

interface DetailsResponse extends Omit<IPDetails, "ip"> {
  status: "success" | "fail";
  message?: string;
  query: string;
}

/** ip-api.com answered, but could not resolve the address. A fallback would not help. */
class LookupRejectedError extends Error {}

export async function fetchIPDetails(ip: string): Promise<IPDetails> {
  const cached = lookupCache.read<IPDetails>(detailsKey(ip));
  if (cached) return cached;

  try {
    const details = await fetchFromIPAPI(ip);
    lookupCache.write(detailsKey(ip), details);
    return details;
  } catch (error) {
    if (error instanceof LookupRejectedError) throw new Error(error.message);

    // The plain-HTTP request failed, for example because the runtime blocks cleartext HTTP.
    // Try the HTTPS service the list already uses; if that fails too, report the first error.
    // Do not cache the fallback so a transient ip-api.com failure does not hide flags for 24 hours
    // and Refresh can retry ip-api.com.
    try {
      return await fetchFromIPWhoIs(ip);
    } catch {
      throw error;
    }
  }
}

async function fetchFromIPAPI(ip: string): Promise<IPDetails> {
  const body = await requestText(`http://ip-api.com/json/${encodeURIComponent(ip)}?fields=${FIELDS}`, {
    accept: "application/json",
  });

  const payload = JSON.parse(body) as DetailsResponse;
  if (payload.status !== "success") {
    throw new LookupRejectedError(payload.message ?? "The lookup service could not resolve this address");
  }

  return { ...payload, ip: payload.query, source: "ip-api.com" };
}

async function fetchFromIPWhoIs(ip: string): Promise<IPDetails> {
  const body = await requestText(`https://ipwho.is/${encodeURIComponent(ip)}`, { accept: "application/json" });
  const details = parseIPWhoIs(body, ip);
  if (!details) throw new Error("The fallback lookup service could not resolve this address");
  return details;
}

/**
 * Maps an ipwho.is reply to our record. Replies for a different address, or with fields of
 * the wrong shape, are dropped, as in the list lookup. This service has no mobile / proxy /
 * hosting flags, so those stay undefined.
 */
export function parseIPWhoIs(body: string, requestedIp: string): IPDetails | undefined {
  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    return undefined;
  }
  if (!payload || typeof payload !== "object") return undefined;

  const item = payload as Record<string, unknown>;
  if (item.success !== true || typeof item.ip !== "string") return undefined;
  if (item.ip.toLowerCase() !== requestedIp.toLowerCase()) return undefined;

  const timezone = objectOf(item.timezone);
  const connection = objectOf(item.connection);
  const asn =
    typeof connection?.asn === "number" && Number.isInteger(connection.asn) && connection.asn > 0
      ? connection.asn
      : undefined;
  const isp = optionalText(connection?.isp);

  return {
    ip: item.ip,
    source: "ipwho.is",
    continent: optionalText(item.continent),
    country: optionalText(item.country),
    countryCode: optionalCountryCode(item.country_code),
    region: optionalText(item.region_code),
    regionName: optionalText(item.region),
    city: optionalText(item.city),
    zip: optionalText(item.postal),
    lat: finiteNumber(item.latitude),
    lon: finiteNumber(item.longitude),
    timezone: optionalText(timezone?.id),
    offset: finiteNumber(timezone?.offset),
    isp,
    org: optionalText(connection?.org),
    as: asn === undefined ? undefined : [`AS${asn}`, isp].filter(Boolean).join(" "),
  };
}

function objectOf(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : undefined;
}

function finiteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function detailsKey(ip: string): string {
  return `details:${ip}`;
}

/** ip-api.com reports the UTC offset in seconds; show it the way people write it. */
export function formatUTCOffset(offsetSeconds: number | undefined): string | undefined {
  if (offsetSeconds === undefined) return undefined;

  const sign = offsetSeconds < 0 ? "-" : "+";
  const total = Math.abs(offsetSeconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);

  return `UTC${sign}${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}
