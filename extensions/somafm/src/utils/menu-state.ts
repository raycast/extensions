import { LaunchType, environment } from "@raycast/api";
import { withCache } from "@raycast/utils";
import { Station } from "../types/station";
import { fetchStations } from "./api";
import { RunningStream, findRunningStreams } from "./playback";
import { getFavorites, getRecentlyPlayed } from "./storage";

export interface MenuState {
  stations: Station[];
  favoriteIds: string[];
  recentIds: string[];
  streams: RunningStream[];
}

export const EMPTY_MENU_STATE: MenuState = { stations: [], favoriteIds: [], recentIds: [], streams: [] };

export function stationsInOrder(stations: Station[], ids: string[]) {
  const byId = new Map(stations.map((station) => [station.id, station]));
  return [...new Set(ids)].map((id) => byId.get(id)).filter((station): station is Station => station !== undefined);
}

export function getQuickStations({ stations, favoriteIds, recentIds }: MenuState) {
  const favorites = stations.filter((station) => favoriteIds.includes(station.id));
  const recent = stationsInOrder(stations, recentIds);
  return { favorites, recent };
}

/**
 * The menu bar refreshes every minute. While nothing is playing, station data comes from a copy
 * cached for up to 10 minutes, so an idle menu bar does not call the SomaFM API every minute.
 */
const getCachedStations = withCache(() => fetchStations({ showErrorToast: false }), {
  maxAge: 10 * 60 * 1000,
  validate: (stations) => stations.length > 0,
});

/**
 * Loads what the menu bar shows. `lastStations` is the station list from the previous load: if
 * SomaFM can't be reached, the menu keeps it, so favorites and the playing station's name stay.
 */
export async function loadMenuState(lastStations: Station[]): Promise<MenuState> {
  const [streams, favoriteIds, recent] = await Promise.all([findRunningStreams(), getFavorites(), getRecentlyPlayed()]);

  // Favorites also shows live song titles on idle stations.
  const showSongs = environment.entryPointName === "somafm-favorites" && (favoriteIds.length || recent.length);
  const fresh = streams.length > 0 || environment.launchType === LaunchType.UserInitiated || showSongs;
  let stations = fresh ? await fetchStations({ showErrorToast: false }) : [];
  if (stations.length === 0) {
    stations = await getCachedStations();
  }
  if (stations.length === 0) {
    stations = lastStations;
  }

  return { streams, favoriteIds, recentIds: recent.map((item) => item.stationId), stations };
}
