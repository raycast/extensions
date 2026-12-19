import { Cache, LocalStorage } from "@raycast/api";
import { getStations, Station } from "./api";
import { listFavoriteGroups } from "./favorites";
import {
  buildWidgetStations,
  networkHasDocks,
  networkHasEbikes,
  networkHasRegularBikes,
  selectFavoriteGroup,
  WidgetStation,
} from "./station-data";

export type FavoriteStationsState =
  | {
      kind: "ready";
      groupName: string;
      stations: WidgetStation[];
      hasEbikes: boolean;
      hasRegularBikes: boolean;
      hasDocks: boolean;
      /** Set when the stations are the last copy, because the update failed. */
      updateError?: string;
      /** When the last copy was downloaded (milliseconds), with `updateError`. */
      savedAt?: number;
    }
  | { kind: "no-network" }
  | { kind: "no-favorites" }
  | { kind: "group-not-found"; name: string }
  | { kind: "error"; message: string };

async function readJson<T>(key: string): Promise<T | undefined> {
  const raw = await LocalStorage.getItem<string>(key);
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return undefined;
  }
}

/** Widgets and the menu bar reuse stations for this time, so that each card does not download the network. */
export const SHARED_STATIONS_MAX_AGE_MS = 60_000;
/** After a failed download, a copy older than this is not shown: the card shows the failure instead. */
export const STALE_STATIONS_LIMIT_MS = 30 * 60_000;

type SavedStations = { savedAt: number; stations: Station[] };

/** `updateError` and `savedAt` are set when CityBikes failed and the stations are the last copy. */
export type SharedStations = { stations: Station[]; updateError?: string; savedAt?: number };

/**
 * The stations of a network, shared by the widgets and the menu bar command. A copy younger than one minute is used
 * as it is. When CityBikes fails (no connection, rate limit), a copy younger than 30 minutes is used and marked.
 */
export async function getSharedStations(
  networkId: string,
  { now = Date.now(), fresh = false }: { now?: number; fresh?: boolean } = {},
): Promise<SharedStations> {
  const cache = new Cache({ namespace: "shared-stations" });
  let saved: SavedStations | undefined;
  try {
    const raw = cache.get(networkId);
    saved = raw ? (JSON.parse(raw) as SavedStations) : undefined;
  } catch {
    saved = undefined;
  }
  const age = saved ? now - saved.savedAt : Infinity;
  if (saved && !fresh && age >= 0 && age < SHARED_STATIONS_MAX_AGE_MS) return { stations: saved.stations };
  try {
    const stations = await getStations(networkId);
    cache.set(networkId, JSON.stringify({ savedAt: now, stations } satisfies SavedStations));
    return { stations };
  } catch (error) {
    if (!saved || !(age >= 0 && age < STALE_STATIONS_LIMIT_MS)) throw error;
    const updateError = error instanceof Error ? error.message : String(error);
    return { stations: saved.stations, updateError, savedAt: saved.savedAt };
  }
}

/**
 * Loads the stations of one favorite group, from the storage keys that the Search Stations command writes.
 * Failures are returned, not thrown: a widget cannot show a toast on its own.
 */
export async function loadFavoriteStations(
  preferredGroup?: string,
  { fresh = false, limit }: { fresh?: boolean; limit?: number } = {},
): Promise<FavoriteStationsState> {
  try {
    const network = await readJson<{ id?: string }>("citybikesNetwork");
    const networkId = typeof network?.id === "string" ? network.id.trim() : "";
    if (!networkId) return { kind: "no-network" };

    const groups = await listFavoriteGroups(networkId);
    const group = selectFavoriteGroup(groups, preferredGroup);
    if (!group) {
      const name = preferredGroup?.trim();
      return name ? { kind: "group-not-found", name } : { kind: "no-favorites" };
    }

    const [{ stations, updateError, savedAt }, renames] = await Promise.all([
      getSharedStations(networkId, { fresh }),
      readJson<Record<string, string>>("stationRenames"),
    ]);
    return {
      kind: "ready",
      groupName: group.name,
      stations: buildWidgetStations(group, stations, renames ?? {}, limit),
      hasEbikes: networkHasEbikes(stations),
      hasDocks: networkHasDocks(stations),
      hasRegularBikes: networkHasRegularBikes(stations),
      ...(updateError ? { updateError, savedAt } : {}),
    };
  } catch (error) {
    return { kind: "error", message: error instanceof Error ? error.message : String(error) };
  }
}
