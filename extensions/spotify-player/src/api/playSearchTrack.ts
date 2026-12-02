import { getRecommendations } from "./getRecommendations";
import { play } from "./play";

export type SearchPlayback = "single" | "recommendations";

// A slower recommendation lookup must not replace a newer search selection.
let latestSelection = 0;

async function getSearchRecommendations(id: string) {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    // Bound the whole lookup, including a rate-limit wait or an unresponsive response body.
    return await Promise.race([
      getRecommendations({ trackIds: [id], signal: controller.signal }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new Error("Recommendations timed out"));
        }, 5000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export async function playSearchTrack(id: string, playback: SearchPlayback) {
  const selection = ++latestSelection;
  const selectedUri = `spotify:track:${id}`;
  const uris = new Set([selectedUri]);

  if (playback === "recommendations") {
    try {
      const response = await getSearchRecommendations(id);
      for (const track of response?.tracks ?? []) {
        if (track.is_playable !== false && !track.is_local && track.uri?.startsWith("spotify:track:")) {
          uris.add(track.uri);
        }
      }
    } catch {
      // Recommendations are not available to every Spotify application. Still play the selected song.
    }
  }

  if (selection !== latestSelection) return;

  const shouldPlay = () => selection === latestSelection;
  const hasRecommendations = uris.size > 1;
  try {
    if (hasRecommendations) {
      await play({ uris: [...uris], shouldPlay });
    } else {
      // Keep the existing desktop-app fallback for single-track playback.
      await play({ id, type: "track", shouldPlay });
    }
  } catch (error) {
    if (!shouldPlay()) return;
    throw error;
  }
  if (!shouldPlay()) return;
  return { hasRecommendations };
}
