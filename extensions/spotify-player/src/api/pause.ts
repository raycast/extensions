import { invalidateCache } from "../helpers/apiCache";
import { getErrorMessage } from "../helpers/getError";
import { runSpotifyScript, SpotifyScriptType } from "../helpers/script";
import { getSpotifyClient } from "../helpers/withSpotifyClient";

function aborted(error: unknown) {
  return error instanceof Error && error.name === "AbortError";
}

/**
 * Pause playback. When `shouldContinue` is set, a rate-limit wait checks it before the delayed
 * request, so an older pause does not stop a song the user started in the meantime.
 */
export async function pause(shouldContinue?: () => boolean) {
  const { spotifyClient } = getSpotifyClient();
  const controller = new AbortController();
  const watch = shouldContinue
    ? setInterval(() => {
        if (!shouldContinue()) controller.abort();
      }, 25)
    : undefined;
  try {
    if (shouldContinue && !shouldContinue()) return;
    await spotifyClient.putMePlayerPause({}, shouldContinue ? { signal: controller.signal } : undefined);
  } catch (err) {
    if (shouldContinue && (controller.signal.aborted || !shouldContinue() || aborted(err))) return;
    const error = getErrorMessage(err);

    if (
      error?.toLocaleLowerCase().includes("restricted device") ||
      error?.toLocaleLowerCase().includes("premium required")
    ) {
      if (shouldContinue && !shouldContinue()) return;
      await runSpotifyScript(SpotifyScriptType.Pause);
      return;
    }
    console.log("pause.ts Error: ", error);
    throw new Error(error);
  } finally {
    if (watch) clearInterval(watch);
    invalidateCache("api:currently-playing");
  }
}
