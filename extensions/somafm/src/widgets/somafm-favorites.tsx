import { Action, ActionPanel, Color, Icon, Widget } from "@raycast/api";
import { usePlaybackWidget } from "../hooks/usePlaybackWidget";
import { stationsInOrder } from "../utils/menu-state";

export default function SomaFMFavorites() {
  const { data, isLoading, unavailable, current, browse, play, stop, revalidate } = usePlaybackWidget();
  // Keep number shortcuts tied to the order stations were starred, even when
  // playback, listener counts or the order of the channel feed changes.
  const favorites = stationsInOrder(data.stations, data.favoriteIds);
  const stations = favorites.length ? favorites : stationsInOrder(data.stations, data.recentIds);

  return (
    <Widget.List
      layout={Widget.List.Layout.Rows}
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {unavailable && <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />}
          <Action title="Browse All Stations" icon={Icon.List} onAction={browse} />
          {!unavailable && <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />}
        </ActionPanel>
      }
    >
      {unavailable ? (
        <Widget.EmptyState title="SomaFM unavailable" subtitle="Press Return to retry" />
      ) : (
        <Widget.EmptyState title="SomaFM Favorites" subtitle="Browse stations and press ⌘. to add favorites" />
      )}
      {stations.slice(0, 12).map((station) => {
        const active = station.id === current?.id;
        const icon = active ? { source: Icon.Stop, tintColor: Color.Red } : Icon.Play;
        const song = station.lastPlaying || station.genre;
        return (
          <Widget.List.Item
            key={station.id}
            id={station.id}
            title={station.title}
            // Raycast splits four or more stations into narrow columns at half width.
            subtitle={stations.length <= 3 ? song : undefined}
            icon={{ value: icon, tooltip: [station.title, song].filter(Boolean).join(" — ") }}
            actions={
              <ActionPanel>
                <Action
                  title={active ? "Stop Playback" : `Play ${station.title}`}
                  icon={icon}
                  onAction={active ? stop : () => play(station)}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}
