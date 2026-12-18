import { Action, ActionPanel, Icon, Widget, open } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useCallback, useEffect, useRef, useState } from "react";
import { setTimeout as sleep } from "node:timers/promises";

import { Command, findArtwork, getPlayback, sendCommand, type Playback } from "../util/now-playing";

const openTidal = () => open("/Applications/TIDAL.app");

export default function NowPlaying() {
  const [playback, setPlayback] = useState<Playback | null>();
  const [failed, setFailed] = useState(false);

  const latestRequest = useRef(0);

  const refresh = useCallback(async () => {
    const request = ++latestRequest.current;
    try {
      const next = await getPlayback();
      if (request !== latestRequest.current) return; // a newer read already landed, don't overwrite it
      setPlayback(next);
      setFailed(false);
    } catch (error) {
      console.error(error);
      if (request !== latestRequest.current) return;
      setPlayback(null);
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    let timer: NodeJS.Timeout;
    let stopped = false;
    const poll = async () => {
      await refresh();
      if (!stopped) timer = setTimeout(poll, 2_000);
    };
    poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [refresh]);

  const { data: artwork, isLoading: artworkLoading } = useCachedPromise(
    findArtwork,
    [playback?.artist, playback?.album],
    {
      execute: Boolean(playback),
      onError: (error) => console.error(error), // the card falls back to a placeholder
    },
  );

  const perform = async (command: number) => {
    try {
      if (!(await sendCommand(command))) await openTidal();
    } catch (error) {
      console.error(error); // the refresh below surfaces a broken MediaRemote as the failed state
    }
    await sleep(500); // TIDAL needs a moment to report the new state
    await refresh();
  };

  return (
    <Widget.Media
      isLoading={playback === undefined || artworkLoading}
      media={
        playback
          ? {
              title: playback.title,
              artist: playback.artist,
              duration: playback.duration,
              position: playback.position,
              observedAt: playback.observedAt,
              isPlaying: playback.isPlaying,
              artwork: artwork ?? undefined,
              appIcon: "extension-icon.png",
            }
          : undefined
      }
      onTogglePlayback={playback ? () => perform(Command.toggle) : undefined}
      onNext={playback ? () => perform(Command.next) : undefined}
      onPrevious={playback ? () => perform(Command.previous) : undefined}
      actions={
        <ActionPanel>
          {playback && (
            <Action
              title={playback.isPlaying ? "Pause" : "Play"}
              icon={playback.isPlaying ? Icon.Pause : Icon.Play}
              onAction={() => perform(Command.toggle)}
            />
          )}
          {failed && <Action title="Retry" icon={Icon.ArrowClockwise} onAction={refresh} />}
          <Action title="Open Tidal" icon="extension-icon.png" onAction={openTidal} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={failed ? "Tidal Player" : "Nothing playing"}
        subtitle={failed ? "Couldn't read playback" : "Play something in Tidal"}
      />
    </Widget.Media>
  );
}
