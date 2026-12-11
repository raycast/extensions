import { invalidateCache } from "../helpers/apiCache";
import { delay } from "../helpers/delay";
import { getErrorMessage } from "../helpers/getError";
import { runSpotifyScript, SpotifyScriptType } from "../helpers/script";
import { getSpotifyClient } from "../helpers/withSpotifyClient";
import { queueShift } from "../helpers/queueEntries";

type QueueEntry = { uri?: string };

// Where a jump landed: on the selected song, before it, or past it. "unclear" means a copy of the song is playing, but
// what Spotify shows can't tell whether it's the selected copy or an earlier one.
export type JumpResult = "reached" | "unclear" | "short" | "past";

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
    // after it can, compared against the queue the skips were counted from.
    const repeated = fresh.filter((item) => item === uri).length > 1;

    await skipForward(skips);
    const landed = reportErrors(() => checkLanding(uri, repeated ? { fresh, skips } : undefined));
    // Callers that don't wait for the landing shouldn't cause an unhandled rejection.
    landed.catch(() => undefined);
    return { landed };
  });
}

/**
 * Which copy of a repeated song is playing, judged from `upcoming`, the songs Spotify now shows after it. `fresh` is
 * the queue the skips were counted from, with the selected copy at position `skips`.
 *
 * Each copy in `fresh` up to the selected one predicts what should follow it. Only the songs `fresh` holds count:
 * Spotify shows about 20 upcoming songs, so songs beyond them come into view after a jump, and say nothing about which
 * copy is playing. When only the selected copy fits, the jump reached it. When only an earlier copy fits, it stopped
 * short. When both fit, or neither does because the queue changed, it's unclear.
 */
export function judgeLanding(
  fresh: QueueUris,
  skips: number,
  uri: string,
  upcoming: QueueUris,
): "reached" | "unclear" | "short" {
  const fits = (copy: number) => {
    const expected = fresh.slice(copy + 1);
    const overlap = Math.min(expected.length, upcoming.length);
    for (let n = 0; n < overlap; n++) if (upcoming[n] !== expected[n]) return false;
    return true;
  };
  const earlier = fresh.slice(0, skips).some((item, copy) => item === uri && fits(copy));
  if (fits(skips)) return earlier ? "unclear" : "reached";
  return earlier ? "short" : "unclear";
}

// Waits for Spotify to report the selected song. For a repeated song, `copies` holds what's needed to tell which copy
// is playing. Only a clear landing ends the wait early. An earlier copy, or a result that's unclear, keeps it waiting
// for all the checks: before a slow device applies the skips, the queue still looks like an earlier copy is playing,
// and a jump counts as running until this returns, so ending early would let another jump add its skips.
// Missed skips are not made up. A device that is only slow to apply the burst, or a song Spotify reports late, looks
// the same as a missed skip, and skipping again then goes past the song.
async function checkLanding(uri: string, copies: { fresh: QueueUris; skips: number } | undefined): Promise<JumpResult> {
  let latest: Awaited<ReturnType<typeof getQueueUris>> | undefined;
  let verdict: JumpResult | undefined;
  for (let attempt = 0; attempt < CHECK_ATTEMPTS; attempt++) {
    if (attempt > 0) await delay(CHECK_INTERVAL_MS);
    latest = await getQueueUris();
    verdict = undefined;
    if (latest.current !== uri) continue;
    if (!copies) return "reached";
    const upcoming = latest.queue.map((item) => item.uri ?? null);
    verdict = judgeLanding(copies.fresh, copies.skips, uri, upcoming);
    if (verdict === "reached") return verdict;
  }
  if (verdict === "unclear") return verdict;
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
