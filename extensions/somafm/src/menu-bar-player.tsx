import { Icon, LaunchType, MenuBarExtra, closeMainWindow, launchCommand, open, showHUD } from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { useRef } from "react";
import { playStation } from "./utils/player";
import { Station } from "./types/station";
import { findStationForStream, stopPlayback } from "./utils/playback";
import { EMPTY_MENU_STATE, loadMenuState } from "./utils/menu-state";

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
  const lastStations = useRef<Station[]>([]);
  const { data, isLoading, mutate } = useCachedPromise(() => loadMenuState(lastStations.current), [], {
    initialData: EMPTY_MENU_STATE,
    keepPreviousData: true,
  });
  const { stations, favoriteIds, recentIds, streams } = data;
  if (stations.length > 0) lastStations.current = stations;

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
