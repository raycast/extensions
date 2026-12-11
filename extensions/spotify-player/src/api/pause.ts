import { invalidateCache } from "../helpers/apiCache";
import { getErrorMessage } from "../helpers/getError";
import { runSpotifyScript, SpotifyScriptType } from "../helpers/script";
import { getSpotifyClient } from "../helpers/withSpotifyClient";

// appFallback: false keeps a refused command from acting on the Spotify app on this computer instead
export async function pause({ appFallback = true } = {}) {
  const { spotifyClient } = getSpotifyClient();
  try {
    await spotifyClient.putMePlayerPause();
  } catch (err) {
    const error = getErrorMessage(err);

    if (
      appFallback &&
      (error?.toLocaleLowerCase().includes("restricted device") ||
        error?.toLocaleLowerCase().includes("premium required"))
    ) {
      await runSpotifyScript(SpotifyScriptType.Pause);
      return;
    }
    console.log("pause.ts Error: ", error);
    throw new Error(error);
  } finally {
    invalidateCache("api:currently-playing");
  }
}
