import { Action, ActionPanel, Icon, Widget, open } from "@raycast/api";

import { loadSpotifyPlayback, type PlaybackCommand } from "./system-playback";
import { togglePlayback } from "../togglePlayPause";
import { runSpotifyScript, SpotifyScriptType } from "../helpers/script";
import { WidgetSetupRequired, useWidgetData } from "./use-widget-data";

const spotifyIcon = "extension-icon.png";

export default function SpotifyPlayerWidget() {
  const { data: playback, error, refresh, isLoading } = useWidgetData("spotify-player-v1", loadSpotifyPlayback, 2_000);
  const perform = async (command: PlaybackCommand) => {
    try {
      if (command === "toggle-play-pause" && !playback) await runSpotifyScript(SpotifyScriptType.Play);
      else if (command === "toggle-play-pause") await togglePlayback();
      else
        await runSpotifyScript(
          command === "next-track" ? SpotifyScriptType.NextTrack : SpotifyScriptType.PreviousTrack,
        );
    } finally {
      await refresh();
    }
  };
  const actions = (
    <ActionPanel>
      {(playback || !error) && (
        <Action
          title={playback?.media.isPlaying ? "Pause" : "Play"}
          icon={playback?.media.isPlaying ? Icon.Pause : Icon.Play}
          onAction={() => perform("toggle-play-pause")}
        />
      )}
      {playback && (
        <ActionPanel.Section>
          <Action
            title="Next Track"
            icon={Icon.Forward}
            shortcut={{
              macOS: { modifiers: ["cmd"], key: "arrowRight" },
              Windows: { modifiers: ["ctrl"], key: "arrowRight" },
            }}
            onAction={() => perform("next-track")}
          />
          <Action
            title="Previous Track"
            icon={Icon.Rewind}
            shortcut={{
              macOS: { modifiers: ["cmd"], key: "arrowLeft" },
              Windows: { modifiers: ["ctrl"], key: "arrowLeft" },
            }}
            onAction={() => perform("previous-track")}
          />
          {playback.appPath && (
            <Action
              title={`Open ${playback.appName}`}
              icon={{ fileIcon: playback.appPath }}
              onAction={() => open(playback.appPath!)}
            />
          )}
        </ActionPanel.Section>
      )}
      {!playback && <Action title="Open Spotify" icon={spotifyIcon} onAction={() => open("spotify:")} />}
      <Action title="Refresh Playback" icon={Icon.ArrowClockwise} onAction={refresh} />
    </ActionPanel>
  );
  return (
    <Widget.Media
      isLoading={isLoading}
      media={
        playback
          ? { ...playback.media, appIcon: playback.appPath ? { fileIcon: playback.appPath } : spotifyIcon }
          : undefined
      }
      onTogglePlayback={() => perform("toggle-play-pause")}
      actions={actions}
    >
      <Widget.EmptyState
        title={error ? "Spotify Player" : "Nothing playing"}
        subtitle={
          error
            ? error instanceof WidgetSetupRequired
              ? error.message
              : "Couldn't read Spotify. Try refreshing."
            : "Play something in Spotify"
        }
      />
    </Widget.Media>
  );
}
