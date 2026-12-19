import { withCache } from "../helpers/apiCache";
import { getErrorMessage } from "../helpers/getError";
import { getSpotifyClient } from "../helpers/withSpotifyClient";

type ContainsMySavedTracksProps = {
  trackIds: string[];
};

async function _containsMySavedTracks({ trackIds }: ContainsMySavedTracksProps) {
  const { spotifyClient } = getSpotifyClient();

  try {
    const response = await spotifyClient.getMeTracksContains(trackIds.join());
    return response;
  } catch (err) {
    const error = getErrorMessage(err);
    console.log("containsMySavedTracks.ts Error:", error);
    throw new Error(error);
  }
}

export function containsMySavedTracks({ trackIds }: ContainsMySavedTracksProps) {
  return withCache(`api:liked:${trackIds.join(",")}`, 30000, () => _containsMySavedTracks({ trackIds }))();
}
