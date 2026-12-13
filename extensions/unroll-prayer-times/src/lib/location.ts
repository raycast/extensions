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
  admin2?: string;
  population?: number;
};

const norm = (s: string | undefined) => (s ?? "").trim().toLowerCase();
/** Lower case without accents, so "Turkiye" finds "Türkiye". */
const fold = (s: string | undefined) =>
  norm(s)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ı/g, "i");

/** Common names for a country that GeoNames spells otherwise. */
const COUNTRY_ALIASES: Record<string, string> = {
  usa: "us",
  "u.s.": "us",
  "u.s.a.": "us",
  "united states of america": "us",
  america: "us",
  uk: "gb",
  "u.k.": "gb",
  "great britain": "gb",
  britain: "gb",
  uae: "ae",
  ksa: "sa",
  turkey: "tr",
  holland: "nl",
};

/**
 * True when one part of what was typed after the city names this result's country or region: "Canada", "CA",
 * "Netherlands" (for "The Netherlands"), "Ontario", "ON", "NY" (New York), "Illinois".
 */
function matchesPart(r: GeoResult, typed: string): boolean {
  const part = fold(typed);
  if (fold(r.country_code) === (COUNTRY_ALIASES[part] ?? part)) return true;
  const fields = [r.country, r.admin1, r.admin2].map(fold).filter(Boolean);
  if (fields.some((f) => f === part || ` ${f} `.includes(` ${part} `))) return true;
  if (part.length >= 3 && fields.some((f) => f.startsWith(part))) return true;
  // A two-letter region, like ON for Ontario or NY for New York.
  const region = fold(r.admin1);
  if (part.length === 2 && region) {
    const initials = region
      .split(/\s+/)
      .map((w) => w[0])
      .join("");
    return region.startsWith(part) || (initials.length === 2 && initials === part);
  }
  return false;
}

/**
 * A typed city, through Open-Meteo's geocoder (GeoNames places, free and keyless). "Copenhagen, Denmark" picks the
 * Copenhagen in Denmark and "London, Ontario, Canada" the one in Ontario: every part after the city has to match. A
 * bare "Copenhagen" picks the biggest one. When the parts match no place, it says so rather than guessing.
 */
async function geocode(city: string): Promise<Place> {
  const [name, ...rest] = city.split(",").map((s) => s.trim());
  const parts = rest.map(norm).filter(Boolean);
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=10&language=en&format=json`;
  const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`Place search failed (${res.status})`);
  const json = (await res.json()) as { results?: GeoResult[] };
  const results = json.results ?? [];
  const matching = results.filter((r) => parts.every((part) => matchesPart(r, part)));
  const best = [...matching].sort((a, b) => (b.population ?? 0) - (a.population ?? 0))[0];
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
