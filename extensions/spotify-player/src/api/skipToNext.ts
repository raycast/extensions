import { delay } from "../helpers/delay";
import { runSpotifyScript, SpotifyScriptType } from "../helpers/script";
import { getSpotifyClient } from "../helpers/withSpotifyClient";
import { controlPlayback } from "./controlPlayback";

export async function skipToNext() {
  const { spotifyClient } = getSpotifyClient();
  await controlPlayback(
    "skipToNext.ts",
    async () => {
      await spotifyClient.postMePlayerNext();
      // Wait for the track to actually skip
      await delay(100);
    },
    () => runSpotifyScript(SpotifyScriptType.NextTrack),
  );
}
