import type { Language, Station } from "./types";

export const STATION_TTL_MS = 24 * 60 * 60 * 1000;

export interface KeyValueCache {
  get(key: string): string | undefined;
  set(key: string, value: string): void;
}

export interface StationList {
  stations: Station[];
  fetchedAt: number;
  /** True when the refresh failed and an expired copy is shown. */
  stale: boolean;
  error?: unknown;
}

function read(cache: KeyValueCache, key: string): { fetchedAt: number; stations: Station[] } | undefined {
  try {
    const value = JSON.parse(cache.get(key) ?? "null");
    return value && Array.isArray(value.stations) && value.stations.length > 0 ? value : undefined;
  } catch {
    return undefined;
  }
}

export async function loadStations(
  language: Language,
  cache: KeyValueCache,
  fetchStations: (language: Language) => Promise<Station[]>,
  now = Date.now(),
): Promise<StationList> {
  const key = `stations-${language}`;
  const cached = read(cache, key);
  if (cached && now - cached.fetchedAt < STATION_TTL_MS) return { ...cached, stale: false };
  try {
    const stations = await fetchStations(language);
    cache.set(key, JSON.stringify({ fetchedAt: now, stations }));
    return { stations, fetchedAt: now, stale: false };
  } catch (error) {
    if (cached) return { ...cached, stale: true, error };
    throw error;
  }
}

export function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Every label a station can be searched by, including both halves of bilingual names. */
export function stationLabels(station: Station): string[] {
  const labels = [station.name, station.standardName].flatMap((label) => [label, ...label.split("/")]);
  return [...new Set(labels.map((label) => label.trim()).filter(Boolean))];
}

export type Resolution = { station: Station } | { problem: "unknown" | "ambiguous" };

/** Resolve a typed ID or name. Never guesses between several matches. */
export function resolveStation(input: string, stations: Station[]): Resolution {
  const raw = input.trim();
  const byId = stations.find((s) => s.id.toLowerCase() === raw.toLowerCase() || s.id === `BE.NMBS.${raw}`);
  if (byId) return { station: byId };

  const query = normalize(raw);
  if (!query) return { problem: "unknown" };
  const matching = (test: (label: string) => boolean) =>
    stations.filter((s) => stationLabels(s).some((label) => test(normalize(label))));

  let found = matching((label) => label === query);
  if (found.length === 0) found = matching((label) => label.startsWith(query));
  if (found.length === 1) return { station: found[0] };
  return { problem: found.length === 0 ? "unknown" : "ambiguous" };
}
