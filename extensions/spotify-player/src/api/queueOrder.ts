import { pause } from "./pause";
import { beginPlaybackSelection, play } from "./play";
import { getSpotifyClient } from "../helpers/withSpotifyClient";

export type QueueItem = {
  uri?: string;
  is_local?: boolean;
};

// Spotify can replay catalog songs and episodes. Local files have no Web API URI.
const REPLAYABLE_URI = /^(spotify:track:|spotify:episode:)/;

export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  if (
    !Number.isInteger(from) ||
    !Number.isInteger(to) ||
    from < 0 ||
    to < 0 ||
    from >= items.length ||
    to >= items.length
  ) {
    throw new Error("That position is outside the queue");
  }
  if (from === to) return items.slice();
  const next = items.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

function replayableUri(uri: string | undefined, isLocal?: boolean) {
  if (!uri || isLocal || !REPLAYABLE_URI.test(uri)) {
    throw new Error("Spotify can't reorder local files from the extension");
  }
  return uri;
}

// The current song stays first so playback can resume at the same position.
export function playbackUris(currentUri: string | undefined, upcoming: readonly QueueItem[]) {
  const uris = currentUri ? [replayableUri(currentUri)] : [];
  for (const item of upcoming) uris.push(replayableUri(item.uri, item.is_local));
  if (uris.length < 2) throw new Error("Add another song before reordering the queue");
  return uris;
}

function sameOrder(fresh: readonly QueueItem[], expected: readonly QueueItem[]) {
  return fresh.length === expected.length && fresh.every((item, index) => item.uri === expected[index]?.uri);
}

function queueItems(queued: { queue?: QueueItem[] } | undefined) {
  return queued?.queue ?? [];
}

function currentUri(queued: { currently_playing?: { uri?: string } } | undefined) {
  return queued?.currently_playing?.uri;
}

/**
 * Spotify has no queue-reorder call. Replay the current song plus the new upcoming order,
 * starting at the same position, and pause again when playback was already paused.
 * `displayed` is the queue the move started from. A newer Spotify queue is left untouched.
 */
export async function commitQueueOrder(displayed: readonly QueueItem[], upcoming: readonly QueueItem[]) {
  const shouldPlay = beginPlaybackSelection();
  const { spotifyClient } = getSpotifyClient();
  const queued = await spotifyClient.getMePlayerQueue();
  if (!shouldPlay()) return;
  if (!sameOrder(queueItems(queued), displayed)) throw new Error("The queue changed. Refresh and try again.");

  const playing = await spotifyClient.getMePlayerCurrentlyPlaying({ additionalTypes: "episode" });
  const sampledAt = Date.now();
  if (!shouldPlay()) return;
  const item = playing?.item as { uri?: string; is_local?: boolean } | undefined;
  if (currentUri(queued) !== item?.uri) throw new Error("The queue changed. Refresh and try again.");

  // Another client can add a song while the playback lookup is in flight. Check again immediately
  // before replay so that addition is not dropped from the rewritten queue.
  const latest = await spotifyClient.getMePlayerQueue();
  if (!shouldPlay()) return;
  if (!sameOrder(queueItems(latest), displayed) || currentUri(latest) !== item?.uri) {
    throw new Error("The queue changed. Refresh and try again.");
  }

  const progress = playing?.progress_ms ?? 0;
  await play({
    uris: playbackUris(item?.uri, upcoming),
    positionMs: progress > 0 ? progress : undefined,
    positionReadAt: sampledAt,
    advancePosition: playing?.is_playing !== false,
    expectedUpcoming: displayed,
    shouldPlay,
  });
  if (!shouldPlay()) return;
  if (playing?.is_playing !== false) return { pauseFailed: false };
  try {
    await pause(shouldPlay);
  } catch {
    return { pauseFailed: true };
  }
  if (!shouldPlay()) return;
  return { pauseFailed: false };
}
