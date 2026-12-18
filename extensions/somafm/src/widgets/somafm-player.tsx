import { Action, ActionPanel, Icon, Widget } from "@raycast/api";
import { usePlaybackWidget } from "../hooks/usePlaybackWidget";
import { getQuickStations } from "../utils/menu-state";

export default function SomaFMPlayer() {
  const { data, isLoading, unavailable, stream, current, browse, play, stop, revalidate } = usePlaybackWidget();
  const { favorites, recent } = getQuickStations(data);
  const song = current?.lastPlaying?.trim();
  const stationName = current?.title ?? "SomaFM";
  const resume = recent[0] ?? favorites[0];
  const alternatives = (favorites.length ? favorites : recent).filter(
    (station) => station.id !== (stream ? current?.id : resume?.id),
  );

  return (
    <Widget.Media
      isLoading={isLoading}
      media={
        stream && {
          title: song || stationName,
          artist: song ? stationName : "Live Radio",
          artwork: current?.largeimage || current?.image || "extension-icon.png",
          isPlaying: true,
          position: 0,
          observedAt: Date.now(),
        }
      }
      actions={
        <ActionPanel>
          {stream ? (
            <Action title="Stop Playback" icon={Icon.Stop} onAction={stop} />
          ) : unavailable ? (
            <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
          ) : resume ? (
            <Action title={`Play ${resume.title}`} icon={Icon.Play} onAction={() => play(resume)} />
          ) : null}
          <Action title="Browse All Stations" icon={Icon.List} onAction={browse} />
          {alternatives.length > 0 && (
            <ActionPanel.Submenu title={favorites.length ? "Favorite Stations" : "Recently Played"} icon={Icon.Music}>
              {alternatives.map((station) => (
                <Action
                  key={station.id}
                  title={station.title}
                  icon={station.image || Icon.Play}
                  onAction={() => play(station)}
                />
              ))}
            </ActionPanel.Submenu>
          )}
          {current && (
            <Action.OpenInBrowser title="Open Song History" url={`https://somafm.com/${current.id}/songhistory.html`} />
          )}
          {(stream || !unavailable) && <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />}
        </ActionPanel>
      }
    >
      {unavailable ? (
        <Widget.EmptyState title="SomaFM unavailable" subtitle="Press Return to retry" />
      ) : (
        <Widget.EmptyState title={resume ? `Play ${resume.title}` : "Browse SomaFM Stations"} />
      )}
    </Widget.Media>
  );
}
