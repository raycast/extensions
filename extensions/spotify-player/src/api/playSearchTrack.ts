import { getRecommendations } from "./getRecommendations";
import { beginPlaybackSelection, play } from "./play";

export type SearchPlayback = "single" | "recommendations";

export type SearchPlaybackResult = {
  hasRecommendations: boolean;
  continuedWithAlbum: boolean;
};

// Recommendations stay on unless the Search preference is explicitly turned off.
export function searchPlaybackFromPreference(continueWithRecommendations: boolean | undefined): SearchPlayback {
  return continueWithRecommendations === false ? "single" : "recommendations";
}

const RECOMMENDATION_LIMIT = 50;

async function getSearchRecommendations(id: string) {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    // Bound the whole lookup, including a rate-limit wait or an unresponsive response body.
    return await Promise.race([
      getRecommendations({ trackIds: [id], limit: RECOMMENDATION_LIMIT, signal: controller.signal }),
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

export async function playSearchTrack(
  id: string,
  playback: SearchPlayback,
  albumId?: string,
): Promise<SearchPlaybackResult | undefined> {
  const shouldPlay = beginPlaybackSelection();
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

  if (!shouldPlay()) return;
  const hasRecommendations = uris.size > 1;
  // When Spotify returns no recommendations, keep going through the song's album instead of stopping.
  const continuedWithAlbum = !hasRecommendations && playback === "recommendations" && Boolean(albumId);
  try {
    if (hasRecommendations) {
      await play({ uris: [...uris], shouldPlay });
    } else if (continuedWithAlbum) {
      await play({ id, type: "track", contextUri: `spotify:album:${albumId}`, shouldPlay });
    } else {
      // Keep the existing desktop-app fallback for single-track playback.
      await play({ id, type: "track", shouldPlay });
    }
  } catch (error) {
    if (!shouldPlay()) return;
    throw error;
  }
  if (!shouldPlay()) return;
  return { hasRecommendations, continuedWithAlbum };
}
