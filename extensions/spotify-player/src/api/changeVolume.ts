import { showHUD } from "@raycast/api";
import { runSpotifyScript, SpotifyScriptType, WinNotSupportedError } from "../helpers/script";
import { getSpotifyClient } from "../helpers/withSpotifyClient";
import { controlPlayback } from "./controlPlayback";

export async function changeVolume(volume: number) {
  const { spotifyClient } = getSpotifyClient();
  await controlPlayback(
    "changeVolume.ts",
    () => spotifyClient.putMePlayerVolume(volume),
    () => runSpotifyScript(SpotifyScriptType.SetVolume, false, volume),
  );
}

export async function changeVolumeWithHUD(volume: number) {
  try {
    await changeVolume(volume);
    await showHUD(`Volume set to ${volume}%`);
  } catch (error) {
    await showHUD(error instanceof WinNotSupportedError ? error.message : "No active device");
  }
}
