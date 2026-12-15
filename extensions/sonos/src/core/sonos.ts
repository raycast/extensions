import { Toast, Widget, showToast } from "@raycast/api";
import { SonosDevice, SonosManager } from "@svrooij/sonos";
import { SonosState } from "@svrooij/sonos/lib/models/sonos-state";
import { Track } from "@svrooij/sonos/lib/models/track";
import * as storage from "./storage";
import { isDefined } from "./utils";

// Raycast commands can run in separate processes, so disable the SDK's service
// event subscriptions before SonosManager adds listeners in @svrooij/sonos.
process.env.SONOS_DISABLE_EVENTS = "true";

export async function formatPlayingState(state: SonosState | null): Promise<string | null> {
  const playing = await isPlaying();
  const icon = playing ? `▶︎` : `⏸︎`;

  if (state === null) {
    return null;
  }

  // This means some kind of track is playing
  if (state.mediaInfo.CurrentURIMetaData === undefined) {
    const track = state.positionInfo.TrackMetaData;

    if (typeof track === "string") {
      return `${icon} ${track}`;
    }

    return `${icon} ${track.Title} - ${track.Artist}`;
  }

  // This means some kind of radio is playing
  const media = state.mediaInfo.CurrentURIMetaData;

  if (typeof media === "string") {
    return `${icon} ${media}`;
  }

  return `${icon} ${media.Title}`;
}

let managerPromise: Promise<SonosManager> | null = null;

export async function getManager(): Promise<SonosManager> {
  if (managerPromise === null) {
    managerPromise = (async () => {
      const nextManager = new SonosManager();
      await nextManager.InitializeWithDiscovery(3);
      return nextManager;
    })().catch((error) => {
      managerPromise = null;
      throw error;
    });
  }

  return managerPromise;
}

export async function getLatestState(): Promise<SonosState | null> {
  const storedState = await storage.getState();

  if (storedState !== null) {
    return storedState.sonosState;
  }

  const coordinator = await getActiveCoordinator();

  if (coordinator === undefined) {
    await showToast({
      title: "No explicit group set",
      style: Toast.Style.Failure,
    });

    return null;
  }

  const state = await storage.setState(coordinator);

  return state.sonosState;
}

export async function isPlaying() {
  const state = await getLatestState();
  return state?.transportState === "PLAYING";
}

export async function getAvailableGroups(): Promise<string[]> {
  const manager = await getManager();
  const groups = manager.Devices.map((device) => device.GroupName).filter(isDefined);
  const uniqueGroups = new Set<string>(groups);

  return Array.from(uniqueGroups);
}

export async function getActiveCoordinator(): Promise<SonosDevice | undefined> {
  const group = await storage.getActiveGroup();
  const coordinator = await getGroupCoordinator(group);

  return coordinator;
}

export async function getGroupCoordinator(group: string | undefined): Promise<SonosDevice | undefined> {
  let coordinator = await getCoordinatorByGroup(group);

  if (coordinator === undefined) {
    await storage.setActiveGroup(undefined);
    coordinator = await getCoordinatorByGroup(await getDefaultGroup());
  }

  if (coordinator === undefined) {
    throw Error("No coordinator found");
  }

  return coordinator;
}

async function getDefaultGroup() {
  const groups = await getAvailableGroups();
  return groups.length > 1 ? undefined : groups[0];
}

async function getCoordinatorByGroup(group: string | undefined): Promise<SonosDevice | undefined> {
  if (!group) return undefined;

  const manager = await getManager();
  const member = manager.Devices.find((device) => device.GroupName === group);
  const coordinator = member?.Coordinator;

  return coordinator;
}

export type WidgetPlaybackResult =
  | {
      status: "ok";
      coordinator: SonosDevice;
      groupName: string | undefined;
      state: SonosState;
      observedAt: number;
      media: Widget.Media.Props["media"];
    }
  | { status: "no-group" }
  | { status: "no-system" };

export async function getWidgetPlaybackState(options?: { forceRefresh?: boolean }): Promise<WidgetPlaybackResult> {
  let coordinator: SonosDevice | undefined;

  try {
    coordinator = await getActiveCoordinator();
  } catch (error) {
    if (error instanceof Error && error.message.includes("No players found")) {
      return { status: "no-system" };
    }
    return { status: "no-group" };
  }

  if (!coordinator) {
    return { status: "no-group" };
  }

  const stored = options?.forceRefresh ? null : await storage.getState();
  const payload = stored ?? (await storage.setState(coordinator));
  const groupName = coordinator.GroupName ?? (await storage.getActiveGroup());
  const media = toWidgetMedia(payload.sonosState, coordinator, payload.timestamp, groupName);

  return {
    status: "ok",
    coordinator,
    groupName,
    state: payload.sonosState,
    observedAt: payload.timestamp,
    media,
  };
}

function parseSonosTimeToSeconds(time: string | undefined): number | undefined {
  if (!time || time === "NOT_IMPLEMENTED") {
    return undefined;
  }

  const parts = time.split(":").map(Number);
  if (parts.length !== 3 || parts.some((part) => !Number.isFinite(part) || part < 0)) {
    return undefined;
  }

  const [hours, minutes, seconds] = parts;
  return hours * 3600 + minutes * 60 + seconds;
}

function resolveArtworkUrl(uri: string | undefined, coordinator: SonosDevice): string | undefined {
  if (!uri) {
    return undefined;
  }

  if (uri.startsWith("http://") || uri.startsWith("https://")) {
    return uri;
  }

  if (uri.startsWith("/")) {
    return `http://${coordinator.Host}:${coordinator.Port}${uri}`;
  }

  return undefined;
}

function asTrack(metadata: string | Track | undefined): Track | undefined {
  if (!metadata || typeof metadata === "string") {
    return undefined;
  }

  return metadata;
}

function toWidgetMedia(
  state: SonosState,
  coordinator: SonosDevice,
  observedAt: number,
  groupName: string | undefined,
): Widget.Media.Props["media"] {
  if (String(state.transportState) === "NO_MEDIA_PRESENT") {
    return undefined;
  }

  const trackMeta = state.positionInfo.TrackMetaData;
  const mediaMeta = state.mediaInfo.CurrentURIMetaData;
  const trackObj = asTrack(trackMeta);
  const mediaObj = asTrack(mediaMeta);

  let title: string | undefined;
  let artist: string | undefined;
  let artwork: string | undefined;

  if (mediaMeta === undefined) {
    if (typeof trackMeta === "string") {
      title = trackMeta || undefined;
    } else if (trackObj) {
      title = trackObj.Title || undefined;
      artist = trackObj.Artist || undefined;
      artwork = resolveArtworkUrl(trackObj.AlbumArtUri, coordinator);
    }
  } else {
    if (typeof mediaMeta === "string") {
      title = mediaMeta || undefined;
    } else if (mediaObj) {
      title = mediaObj.Title || undefined;
      artist = mediaObj.Artist || trackObj?.Title || undefined;
      artwork = resolveArtworkUrl(mediaObj.AlbumArtUri ?? trackObj?.AlbumArtUri, coordinator);
    }
  }

  if (!title) {
    return undefined;
  }

  const parsedDuration = parseSonosTimeToSeconds(state.positionInfo.TrackDuration);
  const duration = parsedDuration && parsedDuration > 0 ? parsedDuration : undefined;
  const position = parseSonosTimeToSeconds(state.positionInfo.RelTime) ?? 0;

  return {
    title,
    artist: artist || groupName,
    artwork,
    duration,
    position,
    observedAt,
    isPlaying: state.transportState === "PLAYING",
    appIcon: "sonos.png",
  };
}
