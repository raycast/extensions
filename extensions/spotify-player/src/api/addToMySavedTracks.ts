import { invalidateCache } from "../helpers/apiCache";
import { getErrorMessage } from "../helpers/getError";
import { getSpotifyClient } from "../helpers/withSpotifyClient";
import { invalidateSavedTrackStatus } from "./containsMySavedTrack";

type AddToMySavedTracksProps = {
  trackIds: string[];
};

export async function addToMySavedTracks({ trackIds }: AddToMySavedTracksProps) {
  const { spotifyClient } = getSpotifyClient();

  try {
    const response = await spotifyClient.putMeTracks(trackIds.join());
    invalidateCache("api:library:tracks");
    invalidateCache("api:currently-playing");
    invalidateSavedTrackStatus(trackIds);
    return response;
  } catch (err) {
    const error = getErrorMessage(err);
    console.log("addToMySavedTracks.ts Error:", error);
    throw new Error(error);
  }
}
