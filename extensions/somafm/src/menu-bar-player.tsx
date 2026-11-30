import {
  Cache,
  Icon,
  LaunchType,
  MenuBarExtra,
  closeMainWindow,
  environment,
  launchCommand,
  open,
  showHUD,
} from "@raycast/api";
import { useCachedState } from "@raycast/utils";
import { useEffect, useState } from "react";
import { playStation } from "./utils/player";
import { Station } from "./types/station";
import { getFavorites, getRecentlyPlayed } from "./utils/storage";
import { fetchStations } from "./utils/api";
import { RunningStream, findRunningStreams, findStationForStream, stopPlayback } from "./utils/playback";

const cache = new Cache();
const STATIONS_CACHE_KEY = "menu-bar-stations";
const STATIONS_TTL_MS = 10 * 60 * 1000;

interface CachedStations {
  fetchedAt: number;
  stations: Station[];
}

/**
 * The menu bar refreshes every minute. Station data (including what song is on) is only fetched
 * again when something is playing, when the user opened the menu, or when the cache is stale, so an
 * idle menu bar does not hit the SomaFM API every minute.
 */
async function getStations(fresh: boolean): Promise<Station[]> {
  const raw = cache.get(STATIONS_CACHE_KEY);
  let cached: CachedStations | undefined;
  try {
    cached = raw ? (JSON.parse(raw) as CachedStations) : undefined;
  } catch {
    cached = undefined;
  }

  if (cached && !fresh && Date.now() - cached.fetchedAt < STATIONS_TTL_MS) {
    return cached.stations;
  }

  const stations = await fetchStations({ showErrorToast: false });
  if (stations.length > 0) {
    cache.set(STATIONS_CACHE_KEY, JSON.stringify({ fetchedAt: Date.now(), stations }));
    return stations;
  }
  return cached?.stations ?? [];
}

async function openBrowseStations() {
  try {
    await launchCommand({ name: "browse-stations", type: LaunchType.UserInitiated });
  } catch (error) {
    console.error("Failed to launch browse-stations command:", error);
  }
}

interface MenuState {
  stations: Station[];
  favoriteIds: string[];
  recentIds: string[];
  streams: RunningStream[];
}

const EMPTY_STATE: MenuState = { stations: [], favoriteIds: [], recentIds: [], streams: [] };

export default function Command() {
  // Every run of a menu bar command starts from scratch. Starting from the state the menu last
  // showed, and replacing it in one step once everything is loaded, keeps the title from flashing
  // through "nothing playing" and "SomaFM" on the way to the station name.
  const [state, setState] = useCachedState<MenuState>("menu-bar-state", EMPTY_STATE);
  const { stations, favoriteIds, recentIds, streams } = state;
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    load();
  }, []);

  async function load() {
    try {
      const [running, favorites, recent] = await Promise.all([
        findRunningStreams(),
        getFavorites(),
        getRecentlyPlayed(),
      ]);
      const fresh = running.length > 0 || environment.launchType === LaunchType.UserInitiated;
      setState({
        streams: running,
        favoriteIds: favorites,
        recentIds: recent.map((item) => item.stationId),
        stations: await getStations(fresh),
      });
    } catch (error) {
      console.error("Failed to load menu bar state:", error);
    } finally {
      setIsLoading(false);
    }
  }

  async function handlePlayStation(station: Station) {
    setIsLoading(true);
    await closeMainWindow();
    await playStation(station);
    // Re-read what is playing here, so the title updates without reopening the menu.
    await load();
  }

  async function handleStop() {
    setIsLoading(true);
    try {
      await stopPlayback();
      await showHUD("SomaFM stopped");
    } catch (error) {
      console.error("Failed to stop playback:", error);
    }
    await load();
  }

  const isPlaying = streams.length > 0;
  const current = isPlaying ? findStationForStream(stations, streams[0].streamUrl) : undefined;
  const favoriteStations = stations.filter((station) => favoriteIds.includes(station.id));
  // Without favorites, offer recently played stations instead, most recent first.
  const recentStations = recentIds
    .map((id) => stations.find((station) => station.id === id))
    .filter((station): station is Station => station !== undefined);
  const quickStations = favoriteStations.length > 0 ? favoriteStations : recentStations;
  const quickTitle = favoriteStations.length > 0 ? "Favorite Stations" : "Recently Played";

  const menuTitle = isPlaying ? (current?.title ?? "SomaFM") : undefined;
  const tooltip = isPlaying
    ? [current?.title ?? "SomaFM", current?.lastPlaying].filter(Boolean).join(" — ")
    : favoriteStations.length > 0
      ? "SomaFM Favorites"
      : "SomaFM - No favorites yet";

  return (
    <MenuBarExtra
      icon={isPlaying ? Icon.SpeakerOn : Icon.Music}
      title={menuTitle}
      tooltip={tooltip}
      isLoading={isLoading}
    >
      {isPlaying && (
        <MenuBarExtra.Section title="Now Playing">
          <MenuBarExtra.Item
            title={current?.lastPlaying ?? current?.title ?? "SomaFM stream"}
            subtitle={current?.lastPlaying ? current.title : undefined}
            icon={current?.image ? { source: current.image } : Icon.Music}
            tooltip="Open song history on somafm.com"
            onAction={() => open(current ? `https://somafm.com/${current.id}/songhistory.html` : "https://somafm.com")}
          />
          <MenuBarExtra.Item
            title={streams.length > 1 ? `Stop (${streams.length} streams playing)` : "Stop"}
            icon={Icon.Stop}
            shortcut={{ modifiers: ["cmd"], key: "s" }}
            onAction={handleStop}
          />
        </MenuBarExtra.Section>
      )}

      {quickStations.length > 0 ? (
        <MenuBarExtra.Section title={quickTitle}>
          {quickStations.map((station) => (
            <MenuBarExtra.Item
              key={station.id}
              title={station.id === current?.id ? `${station.title} (playing)` : station.title}
              subtitle={station.lastPlaying || station.genre}
              tooltip={station.lastPlaying ? `Now Playing: ${station.lastPlaying}` : station.description}
              icon={station.image ? { source: station.image } : Icon.Music}
              onAction={() => handlePlayStation(station)}
            />
          ))}
        </MenuBarExtra.Section>
      ) : (
        <MenuBarExtra.Section title="Favorite Stations">
          <MenuBarExtra.Item
            title="No favorite stations yet"
            subtitle="Star stations in the browser to see them here"
            icon={Icon.Star}
          />
        </MenuBarExtra.Section>
      )}

      <MenuBarExtra.Section>
        <MenuBarExtra.Item title="Browse All Stations" icon={Icon.List} onAction={openBrowseStations} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
