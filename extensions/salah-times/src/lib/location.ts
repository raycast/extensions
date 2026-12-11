import { LocalStorage } from "@raycast/api";

export type Place = {
  latitude: number;
  longitude: number;
  name: string;
  /** ISO 3166-1 alpha-2 country code, upper case, used to pick a calculation method. */
  country: string;
  /** IANA time zone, e.g. "Europe/London". Missing from places cached by older versions. */
  timeZone?: string;
};

type Cached = { place: Place; fetchedAt: number };

const MINUTE_MS = 60 * 1000;

// IP lookups go stale when you travel, so re-check a few times a day.
// A typed city never changes, so its lookup is kept until the setting changes.
const AUTO_MAX_AGE_MS = 6 * 60 * MINUTE_MS;

// After a failed lookup, wait this long before asking the services again. Every card refreshes
// each minute, and free lookup services block clients that retry that often.
const RETRY_AFTER_MS = 5 * MINUTE_MS;

// Three services in a row must fit inside Raycast's 30-second widget limit.
const REQUEST_TIMEOUT_MS = 6_000;

function cacheKey(city: string): string {
  return city ? `place:city:${city.toLowerCase()}` : "place:auto";
}

async function readCache(key: string): Promise<Cached | undefined> {
  const raw = await LocalStorage.getItem<string>(key);
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as Cached;
  } catch {
    return undefined;
  }
}

async function fetchJson(url: string): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`${url} answered ${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

type IpAnswer = {
  latitude?: number | string;
  longitude?: number | string;
  city?: string;
  country_code?: string;
  /** A name in geojs and ipapi.co, an object in ipwho.is. */
  timezone?: string | { id?: string };
  success?: boolean;
  error?: boolean;
};

/** A coordinate as a number, or NaN. `Number(null)` and `Number("")` are 0, which is a real place. */
function coordinate(value: number | string | undefined): number {
  if (typeof value === "number") return value;
  if (typeof value === "string" && value.trim() !== "") return Number(value);
  return NaN;
}

// Free IP lookups rate-limit often, so try several in turn. All answer with the same field names;
// geojs sends the coordinates as strings.
const IP_SERVICES = ["https://ipwho.is/", "https://get.geojs.io/v1/ip/geo.json", "https://ipapi.co/json/"];

async function lookUpByIp(): Promise<Place> {
  const failures: string[] = [];
  for (const url of IP_SERVICES) {
    try {
      const data = (await fetchJson(url)) as IpAnswer;
      const latitude = coordinate(data.latitude);
      const longitude = coordinate(data.longitude);
      if (data.error || data.success === false || !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
        throw new Error(`${url} gave no location`);
      }
      return {
        latitude,
        longitude,
        name: data.city || "Your location",
        country: (data.country_code ?? "").toUpperCase(),
        timeZone: typeof data.timezone === "string" ? data.timezone : data.timezone?.id,
      };
    } catch (error) {
      failures.push(error instanceof Error ? error.message : String(error));
    }
  }
  throw new Error(`Couldn't detect your location (${failures.join("; ")})`);
}

// What people type after the comma that the geocoder doesn't spell the same way.
const REGION_ALIASES: Record<string, string> = {
  usa: "us",
  "united states of america": "us",
  uk: "gb",
  "united kingdom": "gb",
  england: "gb",
  scotland: "gb",
  wales: "gb",
  uae: "ae",
  al: "alabama",
  ak: "alaska",
  az: "arizona",
  ar: "arkansas",
  ca: "california",
  co: "colorado",
  ct: "connecticut",
  de: "delaware",
  dc: "district of columbia",
  fl: "florida",
  ga: "georgia",
  hi: "hawaii",
  id: "idaho",
  il: "illinois",
  in: "indiana",
  ia: "iowa",
  ks: "kansas",
  ky: "kentucky",
  la: "louisiana",
  me: "maine",
  md: "maryland",
  ma: "massachusetts",
  mi: "michigan",
  mn: "minnesota",
  ms: "mississippi",
  mo: "missouri",
  mt: "montana",
  ne: "nebraska",
  nv: "nevada",
  nh: "new hampshire",
  nj: "new jersey",
  nm: "new mexico",
  ny: "new york",
  nc: "north carolina",
  nd: "north dakota",
  oh: "ohio",
  ok: "oklahoma",
  or: "oregon",
  pa: "pennsylvania",
  ri: "rhode island",
  sc: "south carolina",
  sd: "south dakota",
  tn: "tennessee",
  tx: "texas",
  ut: "utah",
  vt: "vermont",
  va: "virginia",
  wa: "washington",
  wv: "west virginia",
  wi: "wisconsin",
  wy: "wyoming",
};

async function lookUpCity(query: string): Promise<Place> {
  // "Cairo, Egypt" or "Paris, TX": search for the city, then keep the result in the named
  // country or state. A two-letter word could be either ("CA", "IN", "GA"), so both are tried.
  const [cityPart, ...rest] = query.split(",").map((part) => part.trim());
  const url = `https://geocoding-api.open-meteo.com/v1/search?count=10&language=en&format=json&name=${encodeURIComponent(cityPart)}`;
  const data = (await fetchJson(url)) as {
    results?: {
      latitude: number;
      longitude: number;
      name: string;
      country?: string;
      country_code?: string;
      admin1?: string;
      timezone?: string;
    }[];
  };
  const results = data.results ?? [];
  const words = rest.filter(Boolean).map((part) => part.toLowerCase());
  const accepts = (r: (typeof results)[number], word: string) => {
    const names = [r.country, r.country_code, r.admin1].map((n) => n?.toLowerCase());
    const alias = REGION_ALIASES[word];
    return names.includes(word) || (alias !== undefined && names.includes(alias));
  };
  const match = words.length ? results.find((r) => words.every((word) => accepts(r, word))) : results[0];
  if (!match) throw new Error(`Couldn't find "${query}"`);
  return {
    latitude: match.latitude,
    longitude: match.longitude,
    name: match.admin1 && match.admin1 !== match.name ? `${match.name}, ${match.admin1}` : match.name,
    country: (match.country_code ?? "").toUpperCase(),
    timeZone: match.timezone,
  };
}

// Both widgets and the week view can start at once; share one lookup between them.
const inFlight = new Map<string, Promise<Place>>();

/** Where to calculate prayer times for: the city in preferences, or the location of this Mac's IP address. */
export function resolvePlace(city: string | undefined): Promise<Place> {
  const query = (city ?? "").trim();
  const running = inFlight.get(query);
  if (running) return running;
  const lookup = resolveUncached(query).finally(() => inFlight.delete(query));
  inFlight.set(query, lookup);
  return lookup;
}

async function resolveUncached(query: string): Promise<Place> {
  const key = cacheKey(query);
  const cached = await readCache(key);
  if (cached) {
    const stale = query === "" && Date.now() - cached.fetchedAt >= AUTO_MAX_AGE_MS;
    if (!stale || (await failedRecently(key))) return cached.place;
    // Wait for the new location: Raycast can end a widget run once it renders, which would drop a
    // lookup left running in the background. If the lookup fails, the old place still gives correct
    // times for most people.
    return lookUp(query, key).catch(() => cached.place);
  }
  if (await failedRecently(key)) {
    throw new Error(query ? `Couldn't find "${query}"` : "Couldn't detect your location");
  }
  return lookUp(query, key);
}

async function lookUp(query: string, key: string): Promise<Place> {
  try {
    const place = query ? await lookUpCity(query) : await lookUpByIp();
    await LocalStorage.setItem(key, JSON.stringify({ place, fetchedAt: Date.now() } satisfies Cached));
    await LocalStorage.removeItem(`${key}:failedAt`);
    return place;
  } catch (error) {
    await LocalStorage.setItem(`${key}:failedAt`, String(Date.now()));
    throw error;
  }
}

async function failedRecently(key: string): Promise<boolean> {
  const failedAt = Number(await LocalStorage.getItem<string>(`${key}:failedAt`));
  return Number.isFinite(failedAt) && Date.now() - failedAt < RETRY_AFTER_MS;
}

/**
 * Look up the detected location again on the next run. The current one stays until a new one
 * arrives, so a failed lookup never leaves the cards without times.
 */
export async function redetectPlace(): Promise<void> {
  const key = cacheKey("");
  await LocalStorage.removeItem(`${key}:failedAt`);
  const cached = await readCache(key);
  if (cached) await LocalStorage.setItem(key, JSON.stringify({ ...cached, fetchedAt: 0 } satisfies Cached));
}
