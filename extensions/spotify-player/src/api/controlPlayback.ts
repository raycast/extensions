import { invalidateCache } from "../helpers/apiCache";
import { getErrorMessage } from "../helpers/getError";

// Spotify refuses Web API playback control without Premium, and on devices only their own app can control.
export function refusesControl(error: string) {
  const message = error.toLowerCase();
  return message.includes("restricted device") || message.includes("premium required");
}

/** Sends a playback command through the Web API, or through the Spotify app on this computer when Spotify refuses it. */
export async function controlPlayback(
  name: string,
  viaWebApi: () => Promise<unknown>,
  viaSpotifyApp: () => Promise<unknown>,
) {
  try {
    await viaWebApi();
  } catch (err) {
    const error = getErrorMessage(err);
    if (refusesControl(error)) {
      await viaSpotifyApp();
      return;
    }
    console.log(`${name} Error:`, error);
    throw new Error(error);
  } finally {
    invalidateCache("api:currently-playing");
  }
}
