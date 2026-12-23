import { describe, expect, it } from "vitest";
import { DeviceChannel, DeviceMode, DeviceType, LoopMode, type MetaInfo, type PlayerStatus } from "../wiim/types";
import { toWidgetMedia } from "./to-media";

const meta: MetaInfo = {
  album: "Album",
  title: "Track",
  subtitle: "",
  artist: "Artist",
  albumArtURI: "http://192.168.1.10/cover.jpg",
  sampleRate: 44100,
  bitDepth: 16,
  bitRate: 320,
  trackId: "1",
};

const status: PlayerStatus = {
  type: DeviceType.MASTER,
  ch: DeviceChannel.STEREO,
  mode: DeviceMode.DLNA,
  loop: LoopMode.ALL,
  eq: 0,
  status: "play",
  currentPosition: 63_634,
  offsetPosition: 63_634,
  totalLength: 240_000,
  alarm: false,
  playlistLength: 5,
  playlistIndex: 2,
  vol: 25,
  mute: false,
};

describe("toWidgetMedia", () => {
  it("converts WiiM millisecond positions and durations to seconds", () => {
    expect(toWidgetMedia(meta, status, 1_000)).toEqual({
      title: "Track",
      artist: "Artist",
      artwork: "http://192.168.1.10/cover.jpg",
      duration: 240,
      position: 63.634,
      observedAt: 1_000,
      isPlaying: true,
      appIcon: "extension-icon.png",
    });
  });

  it("keeps a paused track visible without reporting it as playing", () => {
    const media = toWidgetMedia(meta, { ...status, status: "pause" }, 1_000);

    expect(media).toMatchObject({ title: "Track", isPlaying: false });
  });

  it("keeps a paused track visible when the device reports pause as stop", () => {
    const media = toWidgetMedia(meta, { ...status, status: "stop" }, 1_000);

    expect(media).toMatchObject({ title: "Track", position: 63.634, isPlaying: false });
  });

  it("hides the track when stopped metadata is cleared", () => {
    const stoppedMeta = { ...meta, title: "", subtitle: "", artist: "", albumArtURI: "" };

    expect(toWidgetMedia(stoppedMeta, { ...status, status: "stop" }, 1_000)).toBeUndefined();
  });

  it("falls back to the subtitle and omits unknown durations for live streams", () => {
    const media = toWidgetMedia(
      { ...meta, title: "", subtitle: "Radio Station", albumArtURI: "" },
      { ...status, totalLength: 0 },
      1_000,
    );

    expect(media).toMatchObject({ title: "Radio Station", duration: undefined, position: 63.634 });
    expect(media?.artwork).toBeUndefined();
  });

  it("sanitizes non-finite positions", () => {
    const media = toWidgetMedia(
      meta,
      { ...status, currentPosition: Number.NaN, totalLength: Number.POSITIVE_INFINITY },
      1_000,
    );

    expect(media?.position).toBe(0);
    expect(media?.duration).toBeUndefined();
  });
});
