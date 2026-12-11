import { Action, ActionPanel, Color, Detail, Icon, Keyboard } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { useEffect, useRef, useState } from "react";
import { DroppyGate } from "./components/DroppyGate";
import { asDroppyError, callTool, openDroppy, tool } from "./lib/droppy";
import { describeError, showDroppyFailure } from "./lib/feedback";
import { useLiveRefresh } from "./lib/hooks";
import { escapeMarkdown, formatDuration } from "./lib/format";
import { cacheImage, markdownImage } from "./lib/images";
import { DroppyBlue, DroppyIcon, Muted, tinted } from "./lib/theme";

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
  /** Not sent by Droppy today; read in case a later version hands over a file instead of image data. */
  artwork_path?: string;
};

/** `volume_get`, `volume_set`, `volume_mute`, `audio_output_set`. */
type OutputDevice = { uid: string; name: string; current: boolean; built_in: boolean };
type VolumeState = { percent: number; muted: boolean; devices: OutputDevice[] };

type Sample = { info: NowPlaying; fetchedAt: number };

const POLL_MS = 1500;
const VOLUME_POLL_MS = 4000;
const SKIP_SECONDS = 15;
const VOLUME_STEP = 10;
/** A cached sample older than this is shown as it was, not extrapolated. */
const STALE_MS = 10_000;

async function fetchNowPlaying(): Promise<Sample> {
  return { info: await tool<NowPlaying>("media_now_playing"), fetchedAt: Date.now() };
}

async function fetchVolume(): Promise<VolumeState> {
  return tool<VolumeState>("volume_get");
}

function hasTrack(info: NowPlaying | undefined): info is NowPlaying {
  return !!info && !info.nothing_playing && !!(info.title || info.artist);
}

function trackKey(info: NowPlaying | undefined): string | undefined {
  if (!hasTrack(info)) return undefined;
  return [info.bundle_id ?? "", info.title ?? "", info.artist ?? "", info.album ?? ""].join("\u0000");
}

function hashKey(key: string): string {
  return createHash("sha1").update(key).digest("hex").slice(0, 16);
}

/** Position now: the sample's position plus the time since, while it plays. */
function livePosition(sample: Sample | undefined, now: number): number {
  if (!sample) return 0;
  const base = sample.info.position_seconds ?? 0;
  const age = now - sample.fetchedAt;
  const moved = sample.info.playing && age >= 0 && age < STALE_MS ? age / 1000 : 0;
  const duration = sample.info.duration_seconds ?? undefined;
  const position = base + moved;
  return duration && duration > 0 ? Math.min(position, duration) : position;
}

function useNow(intervalMs: number, enabled: boolean): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!enabled) return;
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs, enabled]);
  return now;
}

/**
 * The cover of the current track as a file, fetched once per track. Droppy
 * returns it as an image block (`include_artwork`), or nothing when the
 * player has no cover.
 */
async function fetchArtwork(key: string): Promise<string | null> {
  const result = await callTool<NowPlaying>("media_now_playing", { include_artwork: true });
  // The track changed while the cover was on its way: it belongs to another song.
  if (trackKey(result.data) !== key) return null;
  const image = result.images[0];
  if (image) return cacheImage("artwork", hashKey(key), image.data, image.mimeType, 30);
  if (typeof result.data.artwork_path === "string" && existsSync(result.data.artwork_path)) {
    return result.data.artwork_path;
  }
  return null;
}

function useArtwork(info: NowPlaying | undefined): string | undefined {
  const key = trackKey(info);
  const { data } = useCachedPromise(fetchArtwork, [key ?? ""], {
    execute: key !== undefined,
    keepPreviousData: false,
    // No cover is not worth a toast: the view shows the track without one.
    onError: () => undefined,
  });
  // A cached cover whose file the system cleaned up since is no cover.
  return key && data && existsSync(data) ? data : undefined;
}

function NowPlayingView() {
  const errorShown = useRef(false);
  const playback = useCachedPromise(fetchNowPlaying, [], {
    keepPreviousData: true,
    onError: (error) => {
      if (errorShown.current) return;
      errorShown.current = true;
      showDroppyFailure(error);
    },
    onData: () => {
      errorShown.current = false;
    },
  });
  // Volume is extra: when it can't be read, the view leaves the Sound actions out rather than toasting every few seconds.
  const volume = useCachedPromise(fetchVolume, [], { keepPreviousData: true, onError: () => undefined });

  useLiveRefresh(playback.revalidate, POLL_MS, true, playback.isLoading);
  useLiveRefresh(volume.revalidate, VOLUME_POLL_MS, true, volume.isLoading);

  const sample = playback.data;
  const info = sample?.info;
  const playing = hasTrack(info) && info.playing;
  const now = useNow(1000, playing);
  const artwork = useArtwork(info);

  async function run(action: () => Promise<unknown>) {
    try {
      await action();
    } catch (error) {
      await showDroppyFailure(error);
    }
  }

  const togglePlayback = () =>
    run(() =>
      playback.mutate(tool("media_play_pause"), {
        optimisticUpdate: (current) =>
          current && {
            info: {
              ...current.info,
              playing: !current.info.playing,
              position_seconds: livePosition(current, Date.now()),
            },
            fetchedAt: Date.now(),
          },
      }),
    );
  const transport = (name: "media_next" | "media_previous") => run(() => playback.mutate(tool(name)));
  const seek = (seconds: number) =>
    run(() =>
      playback.mutate(tool("media_seek", { skip_seconds: seconds }), {
        optimisticUpdate: (current) => {
          if (!current) return current;
          const duration = current.info.duration_seconds ?? Infinity;
          const position = Math.max(0, Math.min(duration, livePosition(current, Date.now()) + seconds));
          return { info: { ...current.info, position_seconds: position }, fetchedAt: Date.now() };
        },
      }),
    );
  const setVolume = (percent: number) =>
    run(() =>
      volume.mutate(tool<VolumeState>("volume_set", { percent }), {
        optimisticUpdate: (current) => current && { ...current, percent, muted: false },
      }),
    );
  const setMuted = (muted: boolean) =>
    run(() =>
      volume.mutate(tool<VolumeState>("volume_mute", { muted }), {
        optimisticUpdate: (current) => current && { ...current, muted },
      }),
    );
  const setOutput = (uid: string) =>
    run(() =>
      volume.mutate(tool<VolumeState>("audio_output_set", { uid }), {
        optimisticUpdate: (current) =>
          current && {
            ...current,
            devices: current.devices.map((device) => ({ ...device, current: device.uid === uid })),
          },
      }),
    );
  const refresh = () => {
    playback.revalidate();
    volume.revalidate();
  };

  const vol = volume.data;
  // Raycast binds Return and Command-Return to the first two actions, so an
  // action in those slots takes no shortcut of its own.
  const refreshAction = (slot: number) => (
    <Action
      title="Refresh"
      icon={Icon.ArrowClockwise}
      shortcut={slot >= 2 ? Keyboard.Shortcut.Common.Refresh : undefined}
      onAction={refresh}
    />
  );
  const openAction = (slot: number) => (
    <Action
      title="Open Droppy"
      icon={DroppyIcon}
      shortcut={slot >= 2 ? Keyboard.Shortcut.Common.Open : undefined}
      onAction={() => openDroppy()}
    />
  );
  const soundSection = (lead: number) =>
    vol ? (
      <ActionPanel.Section title="Sound">
        <Action
          title="Volume up"
          icon={Icon.SpeakerUp}
          shortcut={lead >= 2 ? { modifiers: ["cmd"], key: "arrowUp" } : undefined}
          onAction={() => setVolume(Math.min(100, vol.percent + VOLUME_STEP))}
        />
        <Action
          title="Volume Down"
          icon={Icon.SpeakerDown}
          shortcut={{ modifiers: ["cmd"], key: "arrowDown" }}
          onAction={() => setVolume(Math.max(0, vol.percent - VOLUME_STEP))}
        />
        <Action
          title={vol.muted ? "Unmute" : "Mute"}
          icon={vol.muted ? Icon.SpeakerOn : Icon.SpeakerOff}
          shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
          onAction={() => setMuted(!vol.muted)}
        />
        {vol.devices.length > 1 && (
          <ActionPanel.Submenu
            title="Switch Output"
            icon={Icon.Headphones}
            shortcut={{ modifiers: ["cmd", "shift"], key: "d" }}
          >
            {vol.devices.map((device) => (
              <Action
                key={device.uid}
                title={device.name}
                icon={device.current ? tinted(Icon.Checkmark) : device.built_in ? Icon.Monitor : Icon.Headphones}
                onAction={() => (device.current ? undefined : setOutput(device.uid))}
              />
            ))}
          </ActionPanel.Submenu>
        )}
      </ActionPanel.Section>
    ) : null;

  // Droppy refused (media is off, permission missing) and there is nothing to show yet.
  if (!sample && playback.error) {
    const problem = describeError(asDroppyError(playback.error));
    return (
      <Detail
        isLoading={playback.isLoading}
        markdown={`![Droppy](extension-icon.png?raycast-height=96)\n\n## ${escapeMarkdown(problem.title)}\n\n${escapeMarkdown(
          asDroppyError(playback.error).message || problem.message,
        )}`}
        actions={
          <ActionPanel>
            <Action title="Retry" icon={Icon.ArrowClockwise} onAction={refresh} />
            {problem.fix ? (
              <Action title={problem.fix.title} icon={Icon.ArrowRight} onAction={problem.fix.onAction} />
            ) : (
              openAction(1)
            )}
          </ActionPanel>
        }
      />
    );
  }

  if (!hasTrack(info)) {
    return (
      <Detail
        isLoading={playback.isLoading && !sample}
        markdown={
          sample
            ? "![Droppy](extension-icon.png?raycast-height=96)\n\n## Nothing Is Playing\n\nStart something in Music, Spotify, or any player, and it shows up here."
            : ""
        }
        actions={
          <ActionPanel>
            <Action title="Play" icon={Icon.Play} onAction={() => run(() => playback.mutate(tool("media_play")))} />
            {soundSection(1)}
            <ActionPanel.Section>
              {refreshAction(vol ? 5 : 1)}
              {openAction(vol ? 6 : 2)}
            </ActionPanel.Section>
          </ActionPanel>
        }
      />
    );
  }

  const position = livePosition(sample, now);
  const duration = info.duration_seconds ?? undefined;
  const progress = duration ? `${formatDuration(position)} of ${formatDuration(duration)}` : formatDuration(position);
  const lines = [
    artwork ? markdownImage(artwork, 220, "Artwork") : "",
    `# ${escapeMarkdown(info.title || "Unknown Title")}`,
    info.artist ? `**${escapeMarkdown(info.artist)}**` : "",
    info.album ? escapeMarkdown(info.album) : "",
    progress,
  ].filter(Boolean);
  const currentDevice = vol?.devices.find((device) => device.current);

  return (
    <Detail
      markdown={lines.join("\n\n")}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.TagList title="State">
            <Detail.Metadata.TagList.Item
              text={info.playing ? "Playing" : "Paused"}
              color={info.playing ? DroppyBlue : Muted}
            />
          </Detail.Metadata.TagList>
          {info.app || info.bundle_id ? (
            <Detail.Metadata.Label title="Source" text={info.app || info.bundle_id || ""} />
          ) : null}
          {info.album ? <Detail.Metadata.Label title="Album" text={info.album} /> : null}
          {duration ? <Detail.Metadata.Label title="Length" text={formatDuration(duration)} /> : null}
          {vol && <Detail.Metadata.Separator />}
          {currentDevice && (
            <Detail.Metadata.Label
              title="Output"
              text={currentDevice.name}
              icon={currentDevice.built_in ? Icon.Monitor : Icon.Headphones}
            />
          )}
          {vol && (
            <Detail.Metadata.Label
              title="Volume"
              text={vol.muted ? "Muted" : `${vol.percent}%`}
              icon={
                vol.muted
                  ? { source: Icon.SpeakerOff, tintColor: Color.SecondaryText }
                  : tinted(vol.percent >= 50 ? Icon.SpeakerHigh : Icon.SpeakerLow)
              }
            />
          )}
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <Action
              title={info.playing ? "Pause" : "Play"}
              icon={info.playing ? Icon.Pause : Icon.Play}
              onAction={togglePlayback}
            />
            <Action title="Next Track" icon={Icon.Forward} onAction={() => transport("media_next")} />
            <Action
              title="Previous Track"
              icon={Icon.Rewind}
              shortcut={{ modifiers: ["cmd"], key: "arrowLeft" }}
              onAction={() => transport("media_previous")}
            />
          </ActionPanel.Section>
          <ActionPanel.Section title="Playhead">
            <Action
              title="Skip Forward 15 Seconds"
              icon={Icon.ArrowClockwise}
              shortcut={{ modifiers: ["opt"], key: "arrowRight" }}
              onAction={() => seek(SKIP_SECONDS)}
            />
            <Action
              title="Skip Back 15 Seconds"
              icon={Icon.ArrowCounterClockwise}
              shortcut={{ modifiers: ["opt"], key: "arrowLeft" }}
              onAction={() => seek(-SKIP_SECONDS)}
            />
          </ActionPanel.Section>
          {soundSection(5)}
          <ActionPanel.Section>
            {refreshAction(8)}
            {openAction(9)}
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

export default function Command() {
  return (
    <DroppyGate scopes={["media"]} kind="detail">
      <NowPlayingView />
    </DroppyGate>
  );
}
