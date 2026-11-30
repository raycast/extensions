import {
  Icon,
  LaunchType,
  MenuBarExtra,
  closeMainWindow,
  environment,
  launchCommand,
  open,
  showHUD,
} from "@raycast/api";
import { showFailureToast, useCachedPromise, withCache } from "@raycast/utils";
import { playStation } from "./utils/player";
import { Station } from "./types/station";
import { getFavorites, getRecentlyPlayed } from "./utils/storage";
import { fetchStations } from "./utils/api";
import { RunningStream, findRunningStreams, findStationForStream, stopPlayback } from "./utils/playback";

interface MenuState {
  stations: Station[];
  favoriteIds: string[];
  recentIds: string[];
  streams: RunningStream[];
}

const EMPTY_STATE: MenuState = { stations: [], favoriteIds: [], recentIds: [], streams: [] };

/**
 * The menu bar refreshes every minute. While nothing is playing, station data comes from a copy
 * cached for up to 10 minutes, so an idle menu bar does not call the SomaFM API every minute.
 */
const getCachedStations = withCache(() => fetchStations({ showErrorToast: false }), {
  maxAge: 10 * 60 * 1000,
  validate: (stations) => stations.length > 0,
});

async function loadMenuState(): Promise<MenuState> {
  const [streams, favoriteIds, recent] = await Promise.all([findRunningStreams(), getFavorites(), getRecentlyPlayed()]);

  // Fetch live data (with the current song) while something plays or when the user opens the menu.
  const fresh = streams.length > 0 || environment.launchType === LaunchType.UserInitiated;
  let stations = fresh ? await fetchStations({ showErrorToast: false }) : [];
  if (stations.length === 0) {
    stations = await getCachedStations();
  }

  return { streams, favoriteIds, recentIds: recent.map((item) => item.stationId), stations };
}

async function openBrowseStations() {
  try {
    await launchCommand({ name: "browse-stations", type: LaunchType.UserInitiated });
  } catch (error) {
    console.error("Failed to launch browse-stations command:", error);
  }
}

export default function Command() {
  // Every run of a menu bar command starts from scratch. The cached result of the last load is shown
  // right away and replaced in one step, so the title does not flash while the menu refreshes.
  const { data, isLoading, mutate } = useCachedPromise(loadMenuState, [], {
    initialData: EMPTY_STATE,
    keepPreviousData: true,
  });
  const { stations, favoriteIds, recentIds, streams } = data;

  async function handlePlayStation(station: Station) {
    await closeMainWindow();
    // Reloads afterwards, so the title shows the new station without reopening the menu.
    await mutate(playStation(station));
  }

  async function handleStop() {
    try {
      const stopped = await mutate(stopPlayback());
      await showHUD(stopped > 0 ? "SomaFM stopped" : "No background SomaFM stream is playing");
    } catch (error) {
      await showFailureToast(error, { title: "Failed to stop playback" });
    }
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
