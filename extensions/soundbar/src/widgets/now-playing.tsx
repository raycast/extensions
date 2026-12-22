import { Action, ActionPanel, Icon, Widget } from "@raycast/api";
import { useRef } from "react";
import { useSoundBar } from "../lib/live";
import { appIcon, songApp, songCover, useApps } from "../lib/look";
import { openMixer } from "../lib/soundbar";
import { Status } from "../lib/types";
import { RetryAction, actor, emptyFor, show } from "../lib/widget";

/** The song SoundBar shows, with its cover and how far into it the player is, and play, pause, next and previous. */
export default function NowPlayingWidget() {
  const { data, error, isLoading, isStale, answeredAt, revalidate } = useSoundBar<Status>(["status"], 2_000);
  const opened = useRef(Date.now());
  const apps = useApps();
  const act = actor(revalidate);
  const song = data?.song ?? undefined;
  const app = songApp(song, data?.apps ?? []);
  const empty = (!data && emptyFor(error)) || {
    title: "No song playing",
    subtitle: "A song shows here while your music plays",
  };
  // When this answer arrived: the card counts the song on from here until the next one. A stale
  // answer, from before this launch or kept after a failed read, is shown standing still.
  const at = answeredAt ?? opened.current;
  // A SoundBar before 1.4.1 names the song and nothing more. Then the card is given the moment
  // this song was first seen and no length, so it draws no bar it can't fill truthfully.
  const seen = useRef<{ key: string; at: number }>(undefined);
  const key = song ? `${song.app}\n${song.title}\n${song.artist ?? ""}` : "";
  if (song && seen.current?.key !== key) seen.current = { key, at: Date.now() };
  const placed = typeof song?.position_seconds === "number";
  return (
    <Widget.Media
      isLoading={isLoading || apps.isLoading}
      media={
        song
          ? {
              title: song.title,
              artist: song.artist ?? song.app,
              artwork: songCover(song),
              duration: typeof song.duration_seconds === "number" ? song.duration_seconds : undefined,
              position: placed ? (song.position_seconds as number) : 0,
              observedAt: placed ? at : (seen.current?.at ?? at),
              isPlaying: !isStale && (song.playing ?? app?.playing ?? true),
              appIcon: song.app_id || app ? appIcon({ id: song.app_id ?? app?.id ?? "" }, apps.paths) : undefined,
            }
          : undefined
      }
      onTogglePlayback={async () => void (await act(["play-pause"]))}
      onNext={async () => void (await act(["next"]))}
      onPrevious={async () => void (await act(["previous"]))}
      actions={
        <ActionPanel>
          <Action title="Show Volume Mixer" icon={Icon.List} onAction={show("mixer")} />
          <Action title="Open SoundBar" icon={Icon.AppWindow} onAction={openMixer} />
          <RetryAction onRetry={revalidate} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title={empty.title} subtitle={empty.subtitle} />
    </Widget.Media>
  );
}
