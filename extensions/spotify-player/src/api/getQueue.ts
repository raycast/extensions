import { getErrorMessage } from "../helpers/getError";
import { getSpotifyClient } from "../helpers/withSpotifyClient";
import { TrackObject, EpisodeObject } from "../helpers/spotify.api";

export type QueueItem = TrackObject | EpisodeObject;

// The song or episode that's playing and the ones that come after it.
export type Queue = { current?: QueueItem; queue: QueueItem[] };

export async function getQueue(): Promise<Queue> {
  const { spotifyClient } = getSpotifyClient();
  try {
    // The generated QueueObject type can't be narrowed to a track or episode.
    const response = (await spotifyClient.getMePlayerQueue()) as {
      currently_playing?: QueueItem | null;
      queue?: QueueItem[];
    };
    return { current: response.currently_playing ?? undefined, queue: response.queue ?? [] };
  } catch (err) {
    const error = getErrorMessage(err);
    console.log("getQueue.ts Error:", error);
    throw new Error(error);
  }
}
