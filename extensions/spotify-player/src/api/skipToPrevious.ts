import { invalidateCache } from "../helpers/apiCache";
import { delay } from "../helpers/delay";
import { getErrorMessage } from "../helpers/getError";
import { runSpotifyScript, SpotifyScriptType } from "../helpers/script";
import { getSpotifyClient } from "../helpers/withSpotifyClient";

// appFallback: false keeps a refused command from acting on the Spotify app on this computer instead
export async function skipToPrevious({ appFallback = true } = {}) {
  const { spotifyClient } = getSpotifyClient();

  try {
    await spotifyClient.postMePlayerPrevious();
    // Wait for the track to actually skip
    await delay(100);
  } catch (err) {
    const error = getErrorMessage(err);

    if (
      appFallback &&
      (error?.toLocaleLowerCase().includes("restricted device") ||
        error?.toLocaleLowerCase().includes("premium required"))
    ) {
      await runSpotifyScript(SpotifyScriptType.PreviousTrack);
      return;
    }

    console.log("skipToPrevious.ts Error:", error);
    throw new Error(error);
  } finally {
    invalidateCache("api:currently-playing");
  }
}
