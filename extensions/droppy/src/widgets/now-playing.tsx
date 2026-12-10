import { Action, ActionPanel, getApplications, Icon, Image, launchCommand, LaunchType, Widget } from "@raycast/api";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { useCallback, useEffect, useRef, useState } from "react";
import { asDroppyError, callTool, tool } from "../lib/droppy";
import { describeError, showDroppyFailure } from "../lib/feedback";
import { cacheImage } from "../lib/images";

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

type Snapshot = {
  info: NowPlaying;
  observedAt: number;
  artwork?: string;
  appIcon?: Image.ImageLike;
};

const POLL_MS = 5000;

function trackKey(info: NowPlaying): string | undefined {
  if (info.nothing_playing || !(info.title || info.artist)) return undefined;
  return [info.bundle_id ?? "", info.title ?? "", info.artist ?? "", info.album ?? ""].join("\u0000");
}

export default function NowPlayingWidget() {
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [problem, setProblem] = useState<{ title: string; subtitle: string }>();
  const [isLoading, setIsLoading] = useState(true);
  const artworkByTrack = useRef(new Map<string, string | undefined>());
  const iconByApp = useRef(new Map<string, Image.ImageLike | undefined>());

  const appIcon = useCallback(async (info: NowPlaying) => {
    const id = info.bundle_id || info.app;
    if (!id) return undefined;
    if (iconByApp.current.has(id)) return iconByApp.current.get(id);
    const applications = await getApplications().catch(() => []);
    const match =
      applications.find((app) => info.bundle_id && app.bundleId === info.bundle_id) ??
      applications.find((app) => info.app && app.name === info.app);
    const icon = match ? { fileIcon: match.path } : undefined;
    iconByApp.current.set(id, icon);
    return icon;
  }, []);

  const artwork = useCallback(async (key: string) => {
    if (artworkByTrack.current.has(key)) {
      const known = artworkByTrack.current.get(key);
      if (!known || existsSync(known)) return known;
    }
    const result = await callTool<NowPlaying>("media_now_playing", { include_artwork: true });
    const image = result.images[0];
    const path =
      image && trackKey(result.data) === key
        ? cacheImage(
            "artwork",
            createHash("sha1").update(key).digest("hex").slice(0, 16),
            image.data,
            image.mimeType,
            30,
          )
        : undefined;
    artworkByTrack.current.set(key, path);
    return path;
  }, []);

  const load = useCallback(async () => {
    try {
      const info = await tool<NowPlaying>("media_now_playing");
      const observedAt = Date.now();
      const key = trackKey(info);
      const [art, icon] = key
        ? await Promise.all([artwork(key).catch(() => undefined), appIcon(info)])
        : [undefined, undefined];
      setSnapshot({ info, observedAt, artwork: art, appIcon: icon });
      setProblem(undefined);
    } catch (error) {
      const droppyError = asDroppyError(error);
      const description = describeError(droppyError);
      setSnapshot(undefined);
      setProblem({
        title: description.title,
        subtitle: droppyError.kind === "failed" ? droppyError.message : description.message,
      });
    } finally {
      setIsLoading(false);
    }
  }, [artwork, appIcon]);

  useEffect(() => {
    load();
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [load]);

  const control = (name: string) => async () => {
    try {
      await tool(name);
    } catch (error) {
      await showDroppyFailure(error);
    }
    await load();
  };

  const info = snapshot?.info;
  const key = info ? trackKey(info) : undefined;
  const duration = info?.duration_seconds ?? undefined;

  return (
    <Widget.Media
      isLoading={isLoading}
      media={
        info && key
          ? {
              title: info.title || "Unknown Title",
              artist: info.artist || undefined,
              artwork: snapshot?.artwork ? { source: snapshot.artwork } : undefined,
              duration: duration && duration > 0 ? duration : undefined,
              position: Math.max(0, info.position_seconds ?? 0),
              observedAt: snapshot!.observedAt,
              isPlaying: info.playing,
              appIcon: snapshot?.appIcon,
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
