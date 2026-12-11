import { Cache } from "@raycast/api";
import { randomUUID } from "node:crypto";
import { getErrorMessage } from "../helpers/getError";
import { getSpotifyClient } from "../helpers/withSpotifyClient";

const cache = new Cache();
const revisionKey = (id: string) => `api:liked-revision:${id}`;

export function invalidateSavedTrackStatus(trackIds: string[]) {
  for (const id of trackIds) {
    cache.set(revisionKey(id), randomUUID());
    cache.remove(`api:liked:${id}`);
  }
  if (trackIds.length > 1) cache.remove(`api:liked:${trackIds.join(",")}`);
}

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

export async function containsMySavedTracks({ trackIds }: ContainsMySavedTracksProps) {
  const key = `api:liked:${trackIds.join(",")}`;
  const revisions = trackIds.map((id) => cache.get(revisionKey(id)));
  const isCurrent = () => trackIds.every((id, index) => cache.get(revisionKey(id)) === revisions[index]);
  const raw = cache.get(key);
  if (raw) {
    try {
      const entry = JSON.parse(raw);
      if (
        Date.now() - entry.timestamp < 30_000 &&
        trackIds.every((_, index) => (entry.revisions?.[index] ?? null) === (revisions[index] ?? null))
      ) {
        return entry.data;
      }
    } catch {
      /* proceed */
    }
  }
  const data = await _containsMySavedTracks({ trackIds });
  if (!isCurrent()) throw new Error("Saved-track status changed during lookup");
  cache.set(key, JSON.stringify({ data, revisions, timestamp: Date.now() }));
  return data;
}
