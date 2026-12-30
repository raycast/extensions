import type { Widget } from "@raycast/api";
import type { MetaInfo, PlayerStatus } from "../wiim/types";

export type WidgetMedia = NonNullable<Widget.Media.Props["media"]>;

function toSeconds(milliseconds: number): number {
  return Number.isFinite(milliseconds) && milliseconds > 0 ? milliseconds / 1000 : 0;
}

/**
 * WiiM reports positions and durations in milliseconds; the widget API expects seconds.
 *
 * Note: WiiM reports paused playback as status "stop" on some sources (e.g. Cast), while
 * still returning valid track metadata. A complete stop clears the metadata, so we rely on
 * the presence of a track title rather than the status alone.
 */
export function toWidgetMedia(meta: MetaInfo, status: PlayerStatus, observedAt: number): WidgetMedia | undefined {
  const title = meta.title || meta.subtitle;
  if (!title) {
    return undefined;
  }

  const duration = toSeconds(status.totalLength);

  return {
    title,
    artist: meta.artist || undefined,
    artwork: meta.albumArtURI || undefined,
    duration: duration > 0 ? duration : undefined,
    position: toSeconds(status.currentPosition),
    observedAt,
    isPlaying: status.status === "play",
    appIcon: "extension-icon.png",
  };
}
