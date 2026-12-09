import { invalidateCache } from "../helpers/apiCache";
import { delay } from "../helpers/delay";
import { getErrorMessage } from "../helpers/getError";
import { runSpotifyScript, SpotifyScriptType } from "../helpers/script";
import { getSpotifyClient } from "../helpers/withSpotifyClient";
import { queueShift } from "../helpers/queueEntries";

type QueueEntry = { uri?: string };

// Where a jump landed: on the selected song, before it, or past it.
export type JumpResult = "reached" | "short" | "past";

// How often and how many times to check that the selected song is playing after the skips. The first check runs
// right away. A device can take a few seconds to work through a long burst, and Spotify can report the new song late.
const CHECK_INTERVAL_MS = 250;
const CHECK_ATTEMPTS = 16;

// A queue as a list of URIs: the item playing now, or null when nothing is, followed by the upcoming items.
type QueueUris = readonly (string | null)[];

/**
 * Where the song the user picked is in Spotify's queue now, as a position in `fresh`: 0 when it's playing, `n` when
 * it's the nth upcoming item, which is also how many skips reach it. `position` is where it was in `listed`, the list
 * the user saw.
 *
 * The queue can move on between loading the list and pressing Play, so the two lists are lined up to find the same
 * entry. Without that, a song queued more than once could match an earlier copy. When they can't be lined up, only a
 * song queued once can be found for sure, and a song queued more than once is refused rather than guessed.
 */
export function selectedPosition(fresh: QueueUris, uri: string, position: number, listed?: QueueUris): number {
  const gone = "That song is no longer in the queue. Refresh and try again.";
  const shift = listed ? queueShift(listed, fresh) : undefined;
  if (shift !== undefined) {
    const now = position - shift;
    if (now < 0 || fresh[now] !== uri) throw new Error(gone);
    return now;
  }
  const copies = fresh.flatMap((item, at) => (item === uri ? [at] : []));
  if (copies.length === 0) throw new Error(gone);
  if (copies.length > 1) {
    throw new Error("The queue changed, so it isn't clear which copy of that song you picked. Refresh and try again.");
  }
  return copies[0];
}

/**
 * Spotify's Web API can't jump to a position in the queue, so skip forward one song at a time, as Spotify does when
 * you pick a song further down its queue. The songs after the selected one and the playlist or album stay in place.
 * `index` is the song's position among the upcoming items the user saw, and `listed` is that list: the item playing,
 * or null, followed by the upcoming items.
 *
 * Resolves once the skips are sent. `landed` then resolves to where the jump landed.
 *
 * Only one jump runs at a time, and it counts as running until its landing is checked. A second jump would read a
 * queue the first one's skips haven't reached yet, so the two would add their skips together. Starting a jump while
 * one is running fails with `JumpInProgressError`.
 */
export async function skipToQueueItem(uri: string, index: number, listed?: QueueUris): Promise<Jump> {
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
    const started = await startJump(uri, index, listed);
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

async function startJump(uri: string, index: number, listed: QueueUris | undefined): Promise<Jump> {
  return reportErrors(async () => {
    const queued = await getQueueUris();
    const fresh = [queued.current ?? null, ...queued.queue.map((item) => item.uri ?? null)];
    const skips = selectedPosition(fresh, uri, index + 1, listed);
    if (skips === 0) return { landed: Promise.resolve("reached" as const) };

    // When the song is queued more than once, its URI alone can't tell which copy playback stopped on. The songs
    // that should come after the selected copy can.
    const copies = fresh.filter((item) => item === uri).length;
    const following = copies > 1 ? fresh.slice(skips + 1) : undefined;

    await skipForward(skips);
    const landed = reportErrors(() => checkLanding(uri, skips, following));
    // Callers that don't wait for the landing shouldn't cause an unhandled rejection.
    landed.catch(() => undefined);
    return { landed };
  });
}

/**
 * Whether `upcoming` is what follows the selected copy of `uri`, when the song is queued more than once. `following`
 * lists the songs that came after that copy, and `skips` is how many skips the jump sent.
 *
 * Where the lists overlap, they must match. Stopping on an earlier copy also leaves the selected copy ahead, within
 * `skips` songs, so a copy there means the jump stopped short. That also covers a selected copy that was last in the
 * list, with no songs after it to compare.
 */
export function followsSelectedCopy(
  upcoming: readonly (string | null)[],
  uri: string,
  skips: number,
  following: readonly (string | null)[],
) {
  const overlap = Math.min(following.length, upcoming.length);
  for (let n = 0; n < overlap; n++) if (upcoming[n] !== following[n]) return false;
  return !upcoming.slice(overlap, overlap + skips).includes(uri);
}

// Waits for Spotify to report the selected song, followed by the right songs when that's needed to tell copies apart.
// Missed skips are not made up. A device that is only slow to apply the burst, or a song Spotify reports late, looks
// the same as a missed skip, and skipping again then goes past the song.
async function checkLanding(uri: string, skips: number, following: QueueUris | undefined): Promise<JumpResult> {
  let latest: Awaited<ReturnType<typeof getQueueUris>> | undefined;
  for (let attempt = 0; attempt < CHECK_ATTEMPTS; attempt++) {
    if (attempt > 0) await delay(CHECK_INTERVAL_MS);
    latest = await getQueueUris();
    const upcoming = latest.queue.map((item) => item.uri ?? null);
    if (latest.current === uri && (!following || followsSelectedCopy(upcoming, uri, skips, following))) {
      return "reached";
    }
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
