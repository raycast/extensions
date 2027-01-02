import { showHUD } from "@raycast/api";
import { getErrorMessage } from "../helpers/getError";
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

// Seeks from where Spotify is now. Returns false, without seeking, when nothing is playing or `uri` no longer is.
export async function seekBy(seconds: number, uri?: string): Promise<boolean> {
  const now = await getCurrentlyPlayingUncached();
  if (!now?.item || (uri && now.item.uri !== uri)) return false;
  await seek(Math.max((now.progress_ms ?? 0) / 1000 + seconds, 0), now.item.duration_ms);
  return true;
}

export async function seekByWithHUD(seconds: number) {
  try {
    const moved = `Skipped ${seconds > 0 ? "ahead" : "back"} ${Math.abs(seconds)} seconds`;
    await showHUD((await seekBy(seconds)) ? moved : "Nothing is currently playing");
  } catch (err) {
    await showHUD(getErrorMessage(err));
  }
}
