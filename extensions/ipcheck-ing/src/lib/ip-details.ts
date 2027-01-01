import { lookupCache } from "./cache";
import { GEO_ENDPOINT, optionalCountryCode, optionalText, parseIPWhoIs } from "./geo";
import { requestText } from "./http";
import { IPDetails } from "./types";

// ip-api.com's free tier is HTTP-only; TLS is paid, and free HTTPS alternatives omit the
// mobile / proxy / hosting flags this detail view is built around. The list's city column
// uses a separate HTTPS lookup — this path is only hit when the user asks for a full record.
// When the HTTP request fails, ipwho.is answers over HTTPS with everything but those flags.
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

const FALLBACK_FIELDS = [
  "success",
  "ip",
  "continent",
  "country",
  "country_code",
  "region",
  "region_code",
  "city",
  "postal",
  "latitude",
  "longitude",
  "timezone",
  "connection",
].join(",");

interface DetailsResponse extends Omit<IPDetails, "ip" | "provider"> {
  status: "success" | "fail";
  message?: string;
  query: string;
}

export async function fetchIPDetails(ip: string): Promise<IPDetails> {
  const cached = lookupCache.read<IPDetails>(detailsKey(ip));
  if (cached) return cached;

  let payload: DetailsResponse;
  try {
    payload = await requestIPAPI(ip);
  } catch (error) {
    const fallback = await fetchFallbackDetails(ip).catch(() => undefined);
    if (!fallback) throw error;

    // Not cached: the next lookup or Refresh should try for the full record again.
    return fallback;
  }

  // An answer, just not a useful one (a reserved range, say) — the fallback knows no better.
  if (payload.status !== "success") {
    throw new Error(payload.message ?? "The lookup service could not resolve this address");
  }

  // For an address it knows nothing about, the service still reports success: blank names,
  // coordinates 0, 0 and every flag false. None of that is worth showing as an answer.
  if (!payload.country && !payload.isp && !payload.as) {
    throw new Error("ip-api.com has no record of it");
  }

  const details: IPDetails = { ...payload, ip: payload.query, provider: "ip-api.com" };
  if (!payload.country) {
    // The network is known but the place is not, so these are the same placeholder zeros.
    details.lat = details.lon = details.offset = undefined;
  }
  lookupCache.write(detailsKey(ip), details);

  return details;
}

async function requestIPAPI(ip: string): Promise<DetailsResponse> {
  const body = await requestText(`http://ip-api.com/json/${encodeURIComponent(ip)}?fields=${FIELDS}`, {
    accept: "application/json",
  });

  return JSON.parse(body) as DetailsResponse;
}

async function fetchFallbackDetails(ip: string): Promise<IPDetails | undefined> {
  const body = await requestText(`${GEO_ENDPOINT}/${encodeURIComponent(ip)}?fields=${FALLBACK_FIELDS}`, {
    accept: "application/json",
  });

  const item = parseIPWhoIs(body, ip);
  if (!item) return undefined;

  const timezone = asRecord(item.timezone);
  const connection = asRecord(item.connection);
  const isp = optionalText(connection.isp);
  const asn = optionalNumber(connection.asn);

  return {
    ip,
    provider: "ipwho.is",
    continent: optionalText(item.continent),
    country: optionalText(item.country),
    countryCode: optionalCountryCode(item.country_code),
    region: optionalText(item.region_code),
    regionName: optionalText(item.region),
    city: optionalText(item.city),
    zip: optionalText(item.postal),
    lat: optionalNumber(item.latitude),
    lon: optionalNumber(item.longitude),
    timezone: optionalText(timezone.id),
    offset: optionalNumber(timezone.offset),
    isp,
    org: optionalText(connection.org),
    // `org` names the holder of the address block, which is often not who runs the AS.
    as: asn === undefined ? undefined : [`AS${asn}`, isp].filter(Boolean).join(" "),
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function optionalNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/** `v2`: entries written before 2.0 may hold blank records, so they are never read. */
function detailsKey(ip: string): string {
  return `details-v2:${ip}`;
}

/** Both services report the UTC offset in seconds; show it the way people write it. */
export function formatUTCOffset(offsetSeconds: number | undefined): string | undefined {
  if (offsetSeconds === undefined) return undefined;

  const sign = offsetSeconds < 0 ? "-" : "+";
  const total = Math.abs(offsetSeconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);

  return `UTC${sign}${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}
