import { open } from "@raycast/api";
import { HttpError } from "oazapfts";
import { invalidateCache } from "../helpers/apiCache";
import { getErrorMessage } from "../helpers/getError";
import { checkSpotifyApp } from "../helpers/isSpotifyInstalled";
import { runSpotifyScript, SpotifyScriptType } from "../helpers/script";
import { getSpotifyClient } from "../helpers/withSpotifyClient";
import { getMyDevices } from "./getMyDevices";
import { transfersSettled } from "./transferMyPlayback";
import retry from "async-retry";

type ContextTypes = "album" | "artist" | "playlist" | "track" | "show" | "episode";

type PlayProps = {
  id?: string | undefined;
  type?: ContextTypes | undefined;
  contextUri?: string;
  uris?: string[];
  // Resume this many milliseconds into the first URI. Spotify rejects zero.
  positionMs?: number;
  // When the position was sampled. Playing songs add the time spent waiting before the request is sent.
  positionReadAt?: number;
  advancePosition?: boolean;
  // Upcoming order that must still be on Spotify before a queue rewrite is sent.
  expectedUpcoming?: readonly { uri?: string }[];
  shouldPlay?: () => boolean;
};

const POSITION_RECHECK_MS = 1000;

function trackUrisBody(uris: string[], positionMs?: number) {
  if (positionMs && positionMs > 0) return { uris, position_ms: Math.round(positionMs) };
  return { uris };
}

function sameUpcoming(fresh: readonly { uri?: string }[] | undefined, expected: readonly { uri?: string }[]) {
  const items = fresh ?? [];
  return items.length === expected.length && items.every((item, index) => item.uri === expected[index]?.uri);
}

// Leaves the rewrite alone when the queue changed since the list it was built from, for example because a song was
// added in another app, so that the addition is not dropped. Returns false when a newer Play took over.
async function upcomingStillMatches(
  uris: string[],
  expectedUpcoming: readonly { uri?: string }[],
  shouldPlay?: () => boolean,
) {
  if (shouldPlay && !shouldPlay()) return false;
  const { spotifyClient } = getSpotifyClient();
  const latest = await spotifyClient.getMePlayerQueue();
  if (shouldPlay && !shouldPlay()) return false;
  const queuedUri = (latest?.currently_playing as { uri?: string } | undefined)?.uri;
  if (!sameUpcoming(latest?.queue as { uri?: string }[] | undefined, expectedUpcoming) || queuedUri !== uris[0]) {
    throw new Error("The queue changed. Refresh and try again.");
  }
  return true;
}

// The sampled position goes stale while queue checks, device lookup, or a rate-limit wait run.
async function replayPosition({
  uris,
  positionMs,
  positionReadAt,
  advancePosition,
  expectedUpcoming,
  shouldPlay,
}: PlayProps): Promise<number | undefined> {
  const waitedLong = positionReadAt !== undefined && Date.now() - positionReadAt >= POSITION_RECHECK_MS;
  // A move at position zero, or a paused one, still waits for a device or a retry. Check the queue after a long wait
  // before rewriting it, so a song added meanwhile is not dropped.
  if (!positionMs || positionMs <= 0 || !advancePosition || !positionReadAt) {
    if (expectedUpcoming && uris?.length && waitedLong) {
      if (!(await upcomingStillMatches(uris, expectedUpcoming, shouldPlay))) return undefined;
    }
    return positionMs && positionMs > 0 ? Math.round(positionMs) : undefined;
  }

  let position = positionMs;
  let readAt = positionReadAt;
  if (Date.now() - readAt >= POSITION_RECHECK_MS && uris && uris.length > 0) {
    if (shouldPlay && !shouldPlay()) return undefined;
    const { spotifyClient } = getSpotifyClient();
    const playing = await spotifyClient.getMePlayerCurrentlyPlaying({ additionalTypes: "episode" });
    // Later queue reads must still count toward the resume position.
    const playingReadAt = Date.now();
    if (shouldPlay && !shouldPlay()) return undefined;
    const uri = (playing?.item as { uri?: string } | undefined)?.uri;
    if (uri && uri !== uris[0]) throw new Error("The queue changed. Refresh and try again.");
    // The position lookup is another wait after the queue snapshot. Read the queue again before
    // replacing it, so a song added during that wait is not dropped.
    if (expectedUpcoming && !(await upcomingStillMatches(uris, expectedUpcoming, shouldPlay))) return undefined;
    if (typeof playing?.progress_ms === "number") position = playing.progress_ms;
    if (playing?.is_playing === false) return position > 0 ? Math.round(position) : undefined;
    readAt = playingReadAt;
  }

  const next = position + Math.max(0, Date.now() - readAt);
  return next > 0 ? Math.round(next) : undefined;
}

const uriForType: Record<ContextTypes, string> = {
  album: "spotify:album:",
  artist: "spotify:artist:",
  playlist: "spotify:playlist:",
  track: "spotify:track:",
  show: "spotify:show:",
  episode: "spotify:episode:",
};

let latestSelection = 0;

// Reserve ownership before asynchronous preparation, including recommendation lookups.
export function beginPlaybackSelection() {
  const selection = ++latestSelection;
  return () => selection === latestSelection;
}

export async function play({
  id,
  type,
  contextUri,
  uris,
  positionMs,
  positionReadAt,
  advancePosition,
  expectedUpcoming,
  shouldPlay = beginPlaybackSelection(),
}: PlayProps = {}) {
  // After the moves to another device asked for so far, so it plays where they leave playback.
  await transfersSettled();
  if (!shouldPlay()) return;
  let isSpotifyInstalled = false;
  let startedWindowsPlayback = false;

  try {
    // Usually a device is already active, and Spotify plays on it when the request names no device. Try that first, so
    // Play doesn't wait for the device and app lookups below. They're only needed when no device can play.
    try {
      await startPlayback({
        id,
        type,
        contextUri,
        uris,
        positionMs,
        positionReadAt,
        advancePosition,
        expectedUpcoming,
        shouldPlay,
      });
      return;
    } catch (err) {
      if (!needsAnotherDevice(getErrorMessage(err))) throw err;
    }

    // Spotify couldn't play on the active device, so a cached list showing which device is active may be out of date.
    invalidateCache("api:devices");
    const { devices } = await getMyDevices();
    if (!shouldPlay()) return;
    isSpotifyInstalled = await checkSpotifyApp();
    if (!shouldPlay()) return;

    // If there is an active device, we can just play the track.
    // If there is no active device, we need to open Spotify and play the track.
    // If there is no active device and Spotify is not installed, we need to throw an error.
    const activeDevice = devices?.find((device) => device.is_active);

    if (!activeDevice && isSpotifyInstalled) {
      // For uris array, launch Spotify and play those tracks using Web API.
      // On Windows, opening a URI in Spotify only shows it, so play everything through the Web API there.
      if ((uris && uris.length > 0) || process.platform === "win32") {
        if (process.platform === "win32") {
          // Launch without waiting for Windows media controls. The device API tells us when playback is ready.
          await open("spotify:");
          startedWindowsPlayback = true;
        } else {
          await runSpotifyScript(SpotifyScriptType.Pause, false);
        }
        if (!shouldPlay()) return;

        // Retry logic to handle cases where Spotify is not open yet.
        // Use bail to immediately fail on permanent errors (auth, premium, etc.)
        await retry(
          async (bail) => {
            try {
              if (!shouldPlay()) return;
              console.warn("Trying to play via Web API.");
              // Check for devices - Spotify may not be fully launched yet
              const { devices } = await getMyDevices();
              if (!shouldPlay()) return;
              const activeDevice = devices?.find((device) => device.is_active);
              const deviceId = activeDevice?.id ?? devices?.[0]?.id ?? undefined;

              // Start playback using Web API
              // If Spotify is not fully launched yet, this may throw an error,
              // so we catch it and retry (unless it's a permanent error)
              await startPlayback(
                {
                  id,
                  type,
                  contextUri,
                  uris,
                  positionMs,
                  positionReadAt,
                  advancePosition,
                  expectedUpcoming,
                  shouldPlay,
                },
                deviceId,
              );
            } catch (err) {
              // Spotify may still be opening. Retry only that case; a permanent error stops immediately.
              if (isNoActiveDeviceError(err) || isMissingPlaybackDevice(getErrorMessage(err))) throw err;
              return bail(err);
            }
          },
          { retries: 5, minTimeout: 1000 },
        );
        // Successfully started playback via Web API after launching Spotify.
        return;
      }
      // Album and playlist context has to survive opening Spotify. The desktop command can start only one URI.
      if (contextUri) {
        await playContextAfterOpeningSpotify({ id, type, contextUri, shouldPlay });
        return;
      }
      return await launchSpotifyAndPlay({ id, type });
    }

    const deviceId = activeDevice?.id ?? devices?.[0]?.id ?? undefined;

    await startPlayback(
      { id, type, contextUri, uris, positionMs, positionReadAt, advancePosition, expectedUpcoming, shouldPlay },
      deviceId,
    );
  } catch (err) {
    if (!shouldPlay()) return;
    const error = getErrorMessage(err);

    // The desktop fallback can play one URI, but cannot preserve a context or a multi-song request.
    // On Windows, opening a URI again does not play it. Surface a failed startup instead of reporting success.
    if (
      !uris?.length &&
      !contextUri &&
      isSpotifyInstalled &&
      needsAnotherDevice(error) &&
      !(startedWindowsPlayback && isMissingPlaybackDevice(error))
    ) {
      // Open the Spotify app and play the track there instead.
      await launchSpotifyAndPlay({ id, type });
      return;
    }

    throw new Error(error);
  } finally {
    invalidateCache("api:currently-playing");
  }
}

// Open Spotify, then send the album or playlist context once a device exists.
async function playContextAfterOpeningSpotify({ id, type, contextUri, shouldPlay }: PlayProps) {
  if (shouldPlay && !shouldPlay()) return;
  await runSpotifyScript(SpotifyScriptType.Pause, false);
  if (shouldPlay && !shouldPlay()) return;
  const { spotifyClient } = getSpotifyClient();
  await retry(
    async (bail) => {
      try {
        if (shouldPlay && !shouldPlay()) return;
        const { devices } = await getMyDevices();
        if (shouldPlay && !shouldPlay()) return;
        const activeDevice = devices?.find((device) => device.is_active);
        const deviceId = activeDevice?.id ?? devices?.[0]?.id ?? undefined;
        await spotifyClient.putMePlayerPlay(
          {
            context_uri: contextUri,
            ...(type === "track" && id ? { offset: { uri: `${uriForType.track}${id}` } } : {}),
          },
          { deviceId },
        );
      } catch (err) {
        // A JSON error body is already parsed by the client. Parse only a raw string, then retry
        // while Spotify is still opening. Any other failure is permanent.
        if (isNoActiveDeviceError(err)) throw err;
        return bail(err);
      }
    },
    { retries: 5, minTimeout: 1000 },
  );
}

// Without a device ID, Spotify plays on the active device.
async function startPlayback(
  { id, type, contextUri, uris, positionMs, positionReadAt, advancePosition, expectedUpcoming, shouldPlay }: PlayProps,
  deviceId?: string,
) {
  if (shouldPlay && !shouldPlay()) return;
  const { spotifyClient } = getSpotifyClient();

  // If uris array is provided, play those tracks directly (replaces current playback/queue)
  if (uris && uris.length > 0) {
    const position = await replayPosition({
      uris,
      positionMs,
      positionReadAt,
      advancePosition,
      expectedUpcoming,
      shouldPlay,
    });
    if (shouldPlay && !shouldPlay()) return;
    await spotifyClient.putMePlayerPlay(trackUrisBody(uris, position), {
      deviceId,
    });
    return;
  }

  if (!type || !id) {
    await spotifyClient.putMePlayerPlay(
      { context_uri: contextUri },
      {
        deviceId,
      },
    );
  } else if (type === "track") {
    if (contextUri) {
      await spotifyClient.putMePlayerPlay(
        {
          context_uri: contextUri,
          offset: { uri: `${uriForType.track}${id}` },
        },
        {
          deviceId,
        },
      );
    } else {
      await spotifyClient.putMePlayerPlay(
        { uris: [`${uriForType.track}${id}`] },
        {
          deviceId,
        },
      );
    }
  } else if (type === "episode") {
    await spotifyClient.putMePlayerPlay(
      { uris: [`${uriForType.episode}${id}`] },
      {
        deviceId,
      },
    );
  } else {
    await spotifyClient.putMePlayerPlay(
      { context_uri: `${uriForType[type]}${id}` },
      {
        deviceId,
      },
    );
  }
}

// oazapfts parses a JSON error body before throwing. Parsing that object again throws and hides the Spotify error.
function httpErrorBody(err: unknown): { error?: { message?: unknown } } | undefined {
  if (!(err instanceof HttpError)) return undefined;
  const data = err.data;
  if (typeof data === "string") {
    try {
      return JSON.parse(data) as { error?: { message?: unknown } };
    } catch {
      return undefined;
    }
  }
  if (data && typeof data === "object") return data as { error?: { message?: unknown } };
  return undefined;
}

function isNoActiveDeviceError(err: unknown) {
  const message = httpErrorBody(err)?.error?.message;
  return typeof message === "string" && message.toLowerCase().includes("no active device");
}

function isMissingPlaybackDevice(error: string) {
  const message = error.toLowerCase();
  return ["no device found", "no active device"].some((text) => message.includes(text));
}

// Spotify can't play on the active device, or there isn't one, so play() has to pick a device or open the Spotify app.
function needsAnotherDevice(error: string) {
  const message = error.toLowerCase();
  return (
    isMissingPlaybackDevice(message) || ["restricted device", "premium required"].some((text) => message.includes(text))
  );
}

async function launchSpotifyAndPlay({ id, type }: { id?: string; type?: ContextTypes }) {
  try {
    if (!type || !id) {
      await runSpotifyScript(SpotifyScriptType.Play);
    } else if (type === "track") {
      await runSpotifyScript(SpotifyScriptType.PlayTrack, false, `${uriForType[type]}${id}`);
    } else {
      // For albums/artists/etc we seem to need a delay. Trying 1 second.
      await runSpotifyScript(SpotifyScriptType.PlayTrack, false, `${uriForType[type]}${id}`, 1);
    }
  } catch (error) {
    const message = getErrorMessage(error);
    throw new Error(message);
  }
}
