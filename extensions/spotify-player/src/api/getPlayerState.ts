import { delay } from "../helpers/delay";
import { getErrorMessage } from "../helpers/getError";
import { getPlaybackState } from "./getPlaybackState";
import { pause } from "./pause";
import { play } from "./play";

// Whether playback is paused, the song or episode Spotify is on and how far into it, in milliseconds. With nothing
// playing, playback counts as paused and there's no song.
export type PlayerState = { isPaused: boolean; uri?: string; progressMs?: number };

// How often and how many times to check that Spotify reports a pause or resume. The first check runs right away.
const CHECK_INTERVAL_MS = 250;
const CHECK_ATTEMPTS = 8;

export async function getPlayerState(): Promise<PlayerState | undefined> {
  const state = await getPlaybackState();
  // Spotify answers with no content when nothing is playing.
  if (!state) return { isPaused: true };
  // The generated item type can't be narrowed to a track or episode, so read only the URI.
  const item = state.item as { uri?: string } | null | undefined;
  return { isPaused: state.is_playing === false, uri: item?.uri ?? undefined, progressMs: state.progress_ms };
}

// Spotify can report the old state for a moment after a pause or resume, so wait until it reports the new one.
// Resolves to whether it did.
async function waitForPlayerState(isPaused: boolean) {
  for (let attempt = 0; attempt < CHECK_ATTEMPTS; attempt++) {
    if (attempt > 0) await delay(CHECK_INTERVAL_MS);
    const state = await getPlayerState().catch(() => undefined);
    if (state?.isPaused === isPaused) return true;
  }
  return false;
}

/**
 * Pauses or resumes playback. Resuming sends no song, so Spotify keeps the queue. Spotify refuses to pause what is
 * already paused, or play what is already playing, with "Restriction violated". When Spotify reports playback in the
 * requested state within a couple of seconds, that isn't an error. Its report can lag behind a change made elsewhere.
 */
export async function setPlayerPaused(isPaused: boolean) {
  try {
    await (isPaused ? pause() : play());
  } catch (err) {
    if (!getErrorMessage(err).toLowerCase().includes("restriction violated")) throw err;
    if (!(await waitForPlayerState(isPaused))) throw err;
    return;
  }
  await waitForPlayerState(isPaused);
}
