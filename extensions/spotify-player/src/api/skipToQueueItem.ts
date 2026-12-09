import { invalidateCache } from "../helpers/apiCache";
import { delay } from "../helpers/delay";
import { getErrorMessage } from "../helpers/getError";
import { runSpotifyScript, SpotifyScriptType } from "../helpers/script";
import { getSpotifyClient } from "../helpers/withSpotifyClient";

type QueueEntry = { uri?: string };

// Where a jump landed: on the selected song, before it, or past it.
export type JumpResult = "reached" | "short" | "past";

// How often and how many times to check that the selected song is playing after the skips. The first check runs
// right away. A device can take a few seconds to work through a long burst, and Spotify can report the new song late.
const CHECK_INTERVAL_MS = 250;
const CHECK_ATTEMPTS = 16;

/**
 * How many times to skip forward so `uri` plays. Prefers the position the user picked, so a song that is queued more
 * than once plays from that spot. Returns 0 when the song is already playing and undefined when it left the queue.
 */
export function skipsToReach(
  currentUri: string | undefined,
  queue: readonly QueueEntry[],
  uri: string,
  expectedIndex: number,
): number | undefined {
  if (queue[expectedIndex]?.uri === uri) return expectedIndex + 1;
  const index = queue.findIndex((item) => item.uri === uri);
  if (index !== -1) return index + 1;
  return currentUri === uri ? 0 : undefined;
}

/**
 * Spotify's Web API can't jump to a position in the queue, so skip forward one song at a time, as Spotify does when
 * you pick a song further down its queue. The songs after the selected one and the playlist or album stay in place.
 * `index` is the song's position in the queue the user saw.
 *
 * Resolves once the skips are sent. `landed` then resolves to where the jump landed.
 *
 * Only one jump runs at a time, and it counts as running until its landing is checked. A second jump would read a
 * queue the first one's skips haven't reached yet, so the two would add their skips together. Starting a jump while
 * one is running fails with `JumpInProgressError`.
 */
export async function skipToQueueItem(uri: string, index: number): Promise<Jump> {
  // Checked and set before the first await, so two presses can't both get through.
  if (running) throw new JumpInProgressError();
  let done = () => {};
  running = new Promise<void>((resolve) => {
    done = () => {
      running = undefined;
      resolve();
    };
  });
  try {
    const started = await startJump(uri, index);
    started.landed.then(done, done);
    return started;
  } catch (err) {
    done();
    throw err;
  }
}

type Jump = { landed: Promise<JumpResult> };

export class JumpInProgressError extends Error {
  constructor() {
    super("Still skipping ahead...");
    this.name = "JumpInProgressError";
  }
}

// The jump that's running, from its queue lookup until its landing is checked. Resolves when it finishes.
let running: Promise<void> | undefined;

export function isJumping() {
  return running !== undefined;
}

// Resolves when the running jump has finished, or right away when none is running.
export function jumpFinished(): Promise<void> {
  return running ?? Promise.resolve();
}

async function startJump(uri: string, index: number): Promise<Jump> {
  return reportErrors(async () => {
    const queued = await getQueueUris();
    const skips = skipsToReach(queued.current, queued.queue, uri, index);
    if (skips === undefined) throw new Error("That song is no longer in the queue. Refresh and try again.");
    if (skips === 0) return { landed: Promise.resolve("reached" as const) };

    // When the song is queued more than once, or is also the one playing, its URI alone can't tell which copy
    // playback stopped on. The song that comes after the selected copy can.
    const copies = queued.queue.filter((item) => item.uri === uri).length + (queued.current === uri ? 1 : 0);
    const follower = copies > 1 ? queued.queue[skips]?.uri : undefined;

    await skipForward(skips);
    const landed = reportErrors(() => checkLanding(uri, follower));
    // Callers that don't wait for the landing shouldn't cause an unhandled rejection.
    landed.catch(() => undefined);
    return { landed };
  });
}

// Waits for Spotify to report the selected song, followed by `follower` when that's needed to tell copies apart.
// Missed skips are not made up. A device that is only slow to apply the burst, or a song Spotify reports late, looks
// the same as a missed skip, and skipping again then goes past the song.
async function checkLanding(uri: string, follower: string | undefined): Promise<JumpResult> {
  let latest: Awaited<ReturnType<typeof getQueueUris>> | undefined;
  for (let attempt = 0; attempt < CHECK_ATTEMPTS; attempt++) {
    if (attempt > 0) await delay(CHECK_INTERVAL_MS);
    latest = await getQueueUris();
    if (latest.current === uri && (follower === undefined || latest.queue[0]?.uri === follower)) return "reached";
  }
  return latest?.queue.some((item) => item.uri === uri) ? "short" : "past";
}

async function reportErrors<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    const error = getErrorMessage(err);
    console.log("skipToQueueItem.ts Error:", error);
    throw new Error(error);
  } finally {
    invalidateCache("api:currently-playing");
  }
}

// The generated QueueObject type can't be narrowed to a track or episode, so read only the URIs.
async function getQueueUris() {
  const { spotifyClient } = getSpotifyClient();
  const queued = (await spotifyClient.getMePlayerQueue()) as { currently_playing?: QueueEntry; queue?: QueueEntry[] };
  return { current: queued.currently_playing?.uri, queue: queued.queue ?? [] };
}

// Without Premium, or on a device the Web API can't control, skipping has to go through the Spotify app.
function needsApp(err: unknown) {
  const error = getErrorMessage(err).toLowerCase();
  return error.includes("restricted device") || error.includes("premium required");
}

async function skipForward(count: number) {
  const { spotifyClient } = getSpotifyClient();

  // Send every skip at once. They're identical, so the order Spotify handles them in doesn't matter, and they can't
  // move past the song.
  const results = await Promise.allSettled(Array.from({ length: count }, () => spotifyClient.postMePlayerNext()));
  const failures = results.flatMap((result) => (result.status === "rejected" ? [result.reason as unknown] : []));
  const appSkips = failures.filter(needsApp).length;

  // Fail only when no skip went through. Otherwise the check reports that the jump stopped short.
  if (appSkips === 0 && failures.length === count && count > 0) throw failures[0];

  // The Spotify app can't take a burst, so its skips go one at a time.
  for (let skip = 0; skip < appSkips; skip++) {
    await runSpotifyScript(SpotifyScriptType.NextTrack);
  }
}
