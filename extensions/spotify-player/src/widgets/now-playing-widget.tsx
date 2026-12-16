import { Action, ActionPanel, Icon, Widget, open } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect, useState } from "react";

import { findCatalogArtwork, loadSpotifyPlayback, WidgetSetupRequired } from "./spotify-playback";
import { togglePlayback } from "../togglePlayPause";
import { runSpotifyScript, SpotifyScriptType } from "../helpers/script";

type PlaybackCommand = "toggle-play-pause" | "next-track" | "previous-track";

const spotifyIcon = "extension-icon.png";
export const REVALIDATION_LOADING_DELAY_MS = 500;

export default function SpotifyPlayerWidget() {
  const {
    data: playback,
    error,
    isLoading,
    revalidate,
  } = useCachedPromise(loadSpotifyPlayback, [], {
    keepPreviousData: true,
    // Widgets can't show a toast on their own, so the card shows the error instead.
    onError: () => {},
  });
  // Only search the catalog when Spotify has no artwork for the track. It stays out of `isLoading`, so a slow
  // search never holds back play/pause changes.
  const { data: catalogArtwork } = useCachedPromise(
    findCatalogArtwork,
    [playback?.media.title ?? "", playback?.media.artist, playback?.album],
    { execute: Boolean(playback && !playback.media.artwork), onError: () => {} },
  );

  const [hasLoaded, setHasLoaded] = useState(false);
  const [showDelayedLoading, setShowDelayedLoading] = useState(false);

  // Keep `isLoading` true on the initial load so snapshot runs finish with fresh data,
  // then delay it on subsequent polls so quick checks while Spotify is closed don't flicker the empty state.
  useEffect(() => {
    if (!isLoading) {
      setHasLoaded(true);
      setShowDelayedLoading(false);
      return;
    }

    if (!hasLoaded) return;

    const timer = setTimeout(() => {
      setShowDelayedLoading(true);
    }, REVALIDATION_LOADING_DELAY_MS);
    return () => clearTimeout(timer);
  }, [hasLoaded, isLoading]);

  const widgetIsLoading = isLoading && (!hasLoaded || showDelayedLoading);

  // Raycast keeps the widget running while its card is visible, so follow playback while it's on screen.
  useEffect(() => {
    const timer = setInterval(revalidate, 2_000);
    return () => clearInterval(timer);
  }, [revalidate]);

  const perform = async (command: PlaybackCommand) => {
    try {
      if (command === "toggle-play-pause" && !playback) await runSpotifyScript(SpotifyScriptType.Play);
      else if (command === "toggle-play-pause") await togglePlayback();
      else
        await runSpotifyScript(
          command === "next-track" ? SpotifyScriptType.NextTrack : SpotifyScriptType.PreviousTrack,
        );
    } finally {
      await revalidate();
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
          <Action
            title={`Open ${playback.appName}`}
            icon={{ fileIcon: playback.appPath }}
            onAction={() => open(playback.appPath)}
          />
        </ActionPanel.Section>
      )}
      {!playback && <Action title="Open Spotify" icon={spotifyIcon} onAction={() => open("spotify:")} />}
      <Action title="Refresh Playback" icon={Icon.ArrowClockwise} onAction={revalidate} />
    </ActionPanel>
  );
  return (
    <Widget.Media
      isLoading={widgetIsLoading}
      media={
        playback
          ? {
              ...playback.media,
              artwork: playback.media.artwork ?? catalogArtwork,
              appIcon: { fileIcon: playback.appPath },
            }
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
