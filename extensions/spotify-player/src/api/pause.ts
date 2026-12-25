import { runSpotifyScript, SpotifyScriptType } from "../helpers/script";
import { getSpotifyClient } from "../helpers/withSpotifyClient";
import { controlPlayback } from "./controlPlayback";

export async function pause() {
  const { spotifyClient } = getSpotifyClient();
  await controlPlayback(
    "pause.ts",
    () => spotifyClient.putMePlayerPause(),
    () => runSpotifyScript(SpotifyScriptType.Pause),
  );
}
