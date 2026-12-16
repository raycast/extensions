import { runSpotifyScript, SpotifyScriptType } from "../helpers/script";
import { getSpotifyClient } from "../helpers/withSpotifyClient";
import { controlPlayback } from "./controlPlayback";
import { getCurrentlyPlayingUncached } from "./getCurrentlyPlaying";
import { skipToNext } from "./skipToNext";

/**
 * Seek to a position (in seconds) in the current track.
 * Pass `durationMs` to avoid an extra API call to check track duration.
 */
export async function seek(position: number, durationMs?: number): Promise<"next" | "position" | "error"> {
  const { spotifyClient } = getSpotifyClient();

  // If caller provided duration, use it directly instead of fetching currently playing
  let trackDurationMs = durationMs;
  if (trackDurationMs === undefined) {
    const response = await getCurrentlyPlayingUncached();
    if (!response?.item) return "error";
    trackDurationMs = response.item.duration_ms;
  }

  if (trackDurationMs && position * 1000 > trackDurationMs) {
    await skipToNext();
    return "next";
  }

  await controlPlayback(
    "seek.ts",
    () => spotifyClient.putMePlayerSeek(Math.round(position * 1000)),
    () => runSpotifyScript(SpotifyScriptType.SetPosition, false, position),
  );
  return "position";
}
