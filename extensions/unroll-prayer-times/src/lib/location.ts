import { Cache } from "@raycast/api";

export type Place = {
  /** "Copenhagen" */
  name: string;
  /** ISO 3166-1 alpha-2, "DK" */
  country?: string;
  latitude: number;
  longitude: number;
  /** True when the place comes from the internet connection rather than the City setting. */
  approximate: boolean;
};

export class PlaceNotFoundError extends Error {
  constructor(public city: string) {
    super(`Couldn't find ${city}`);
  }
}

const cache = new Cache({ namespace: "places" });
const HOUR_MS = 60 * 60 * 1000;

type GeoResult = {
  name: string;
  latitude: number;
  longitude: number;
  country_code?: string;
  country?: string;
  admin1?: string;
  population?: number;
};

const norm = (s: string | undefined) => (s ?? "").trim().toLowerCase();

/**
 * A typed city, through Open-Meteo's geocoder (GeoNames places, free and keyless). "Copenhagen, Denmark" picks the
 * Copenhagen in Denmark; a bare "Copenhagen" picks the biggest one.
 */
async function geocode(city: string): Promise<Place> {
  const [name, ...rest] = city.split(",").map((s) => s.trim());
  const hint = norm(rest.join(","));
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=10&language=en&format=json`;
  const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`Place search failed (${res.status})`);
  const json = (await res.json()) as { results?: GeoResult[] };
  const results = json.results ?? [];
  const matching = hint
    ? results.filter((r) =>
        [r.country, r.country_code, r.admin1].some((v) => norm(v) === hint || norm(v).startsWith(hint)),
      )
    : results;
  const best = [...(matching.length ? matching : results)].sort((a, b) => (b.population ?? 0) - (a.population ?? 0))[0];
  if (!best) throw new PlaceNotFoundError(city);
  return {
    name: best.name,
    country: best.country_code?.toUpperCase(),
    latitude: best.latitude,
    longitude: best.longitude,
    approximate: false,
  };
}

/** The approximate place of the internet connection, through GeoJS (free, keyless, no account). */
async function fromConnection(): Promise<Place> {
  const res = await fetch("https://get.geojs.io/v1/ip/geo.json", { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`Location lookup failed (${res.status})`);
  const json = (await res.json()) as { city?: string; country_code?: string; latitude?: string; longitude?: string };
  const latitude = Number(json.latitude);
  const longitude = Number(json.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) throw new Error("Location lookup failed");
  return {
    name: json.city || "Your location",
    country: json.country_code?.toUpperCase(),
    latitude: Number(latitude.toFixed(3)),
    longitude: Number(longitude.toFixed(3)),
    approximate: true,
  };
}

/**
 * Where to show times for. A typed city is looked up once; the connection's place is looked up again every few
 * hours, so the times follow someone who travels.
 */
export async function resolvePlace(city: string | undefined): Promise<Place> {
  const typed = (city ?? "").trim();
  const key = typed ? `city:${norm(typed)}` : "connection";
  const keepMs = typed ? 30 * 24 * HOUR_MS : 6 * HOUR_MS;
  const hit = cache.get(key);
  if (hit) {
    const saved = JSON.parse(hit) as { at: number; place: Place };
    if (Date.now() - saved.at < keepMs) return saved.place;
  }
  try {
    const place = typed ? await geocode(typed) : await fromConnection();
    cache.set(key, JSON.stringify({ at: Date.now(), place }));
    return place;
  } catch (error) {
    if (hit && !(error instanceof PlaceNotFoundError)) return (JSON.parse(hit) as { place: Place }).place;
    throw error;
  }
}
