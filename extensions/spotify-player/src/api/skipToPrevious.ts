import { delay } from "../helpers/delay";
import { runSpotifyScript, SpotifyScriptType } from "../helpers/script";
import { getSpotifyClient } from "../helpers/withSpotifyClient";
import { controlPlayback } from "./controlPlayback";

export async function skipToPrevious() {
  const { spotifyClient } = getSpotifyClient();
  await controlPlayback(
    "skipToPrevious.ts",
    async () => {
      await spotifyClient.postMePlayerPrevious();
      // Wait for the track to actually skip
      await delay(100);
    },
    () => runSpotifyScript(SpotifyScriptType.PreviousTrack),
  );
}
