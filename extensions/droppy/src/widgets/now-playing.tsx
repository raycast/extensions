import { Action, ActionPanel, getApplications, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { callTool, tool, widgetDeadline } from "../lib/droppy";
import { useLiveRefresh } from "../lib/hooks";
import { cacheImage } from "../lib/images";
import { runWidgetAction, widgetProblem } from "../lib/widgets";

/** `media_now_playing`, as MediaMCPCapability.nowPlayingJSON builds it. */
type NowPlaying = {
  nothing_playing: boolean;
  playing: boolean;
  title?: string;
  artist?: string;
  album?: string;
  app?: string | null;
  bundle_id?: string | null;
  position_seconds?: number;
  duration_seconds?: number | null;
};

type Sample = { info: NowPlaying; observedAt: number };

const POLL_MS = 5000;

function trackKey(info: NowPlaying): string | undefined {
  if (info.nothing_playing || !(info.title || info.artist)) return undefined;
  return [info.bundle_id ?? "", info.title ?? "", info.artist ?? "", info.album ?? ""].join("\u0000");
}

async function fetchNowPlaying(): Promise<Sample> {
  return { info: await tool<NowPlaying>("media_now_playing", {}, widgetDeadline()), observedAt: Date.now() };
}

/** The track's cover as a file, or null when the player has none (or the track changed meanwhile). */
async function fetchArtwork(key: string): Promise<string | null> {
  const result = await callTool<NowPlaying>("media_now_playing", { include_artwork: true }, widgetDeadline());
  const image = result.images[0];
  if (!image || trackKey(result.data) !== key) return null;
  const name = createHash("sha1").update(key).digest("hex").slice(0, 16);
  return cacheImage("artwork", name, image.data, image.mimeType, 30);
}

/** The playing app's icon, found by bundle id or name. */
async function fetchAppIcon(bundleID: string, name: string): Promise<string | null> {
  const applications = await getApplications();
  const match =
    applications.find((app) => bundleID && app.bundleId === bundleID) ??
    applications.find((app) => name && app.name === name);
  return match?.path ?? null;
}

export default function NowPlayingWidget() {
  const playback = useCachedPromise(fetchNowPlaying, [], {
    keepPreviousData: true,
    // The empty state shows the failure; a widget never toasts on its own.
    onError: () => undefined,
  });
  useLiveRefresh(playback.revalidate, POLL_MS, true, playback.isLoading);

  // What's playing can't be read now, so the last track may have stopped: show the failure instead.
  const snapshot = playback.error ? undefined : playback.data;
  const problem = playback.error ? widgetProblem(playback.error) : undefined;
  const key = snapshot ? trackKey(snapshot.info) : undefined;

  // Fetched once per track and kept between runs; a cover is not worth an error.
  const artwork = useCachedPromise(fetchArtwork, [key ?? ""], {
    execute: key !== undefined,
    keepPreviousData: false,
    onError: () => undefined,
  });
  const artworkPath = key && artwork.data && existsSync(artwork.data) ? artwork.data : undefined;
  const appIcon = useCachedPromise(fetchAppIcon, [snapshot?.info.bundle_id ?? "", snapshot?.info.app ?? ""], {
    execute: !!(snapshot?.info.bundle_id || snapshot?.info.app),
    onError: () => undefined,
  });

  const control = (name: string) => async () => {
    await runWidgetAction("now-playing", (options) => tool(name, {}, options));
    playback.revalidate();
  };

  const info = snapshot?.info;
  const duration = info?.duration_seconds ?? undefined;

  return (
    <Widget.Media
      // The first complete display waits for the cover and the app's icon too.
      isLoading={playback.isLoading || (key !== undefined && artwork.isLoading) || appIcon.isLoading}
      media={
        info && key
          ? {
              title: info.title || "Unknown Title",
              artist: info.artist || undefined,
              artwork: artworkPath ? { source: artworkPath } : undefined,
              duration: duration && duration > 0 ? duration : undefined,
              position: Math.max(0, info.position_seconds ?? 0),
              observedAt: snapshot!.observedAt,
              isPlaying: info.playing,
              appIcon: appIcon.data ? { fileIcon: appIcon.data } : undefined,
            }
          : undefined
      }
      onTogglePlayback={control("media_play_pause")}
      onNext={control("media_next")}
      onPrevious={control("media_previous")}
      actions={
        <ActionPanel>
          <Action
            title="Open Now Playing"
            icon={Icon.Music}
            onAction={() => launchCommand({ name: "now-playing", type: LaunchType.UserInitiated })}
          />
        </ActionPanel>
      }
    >
      {problem ? (
        <Widget.EmptyState title={problem.title} subtitle={problem.subtitle} />
      ) : (
        <Widget.EmptyState title="Nothing is playing" subtitle="Start music in any player" />
      )}
    </Widget.Media>
  );
}
