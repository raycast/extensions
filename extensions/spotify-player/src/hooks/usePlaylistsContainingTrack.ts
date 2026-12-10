import { usePromise } from "@raycast/utils";
import { useCallback, useRef } from "react";
import { SimplifiedPlaylistObject } from "../helpers/spotify.api";
import { playlistContainsTrack } from "../api/playlistContainsTrack";

type UsePlaylistsContainingTrackProps = {
  playlists: SimplifiedPlaylistObject[];
  trackUri?: string;
  options?: { execute?: boolean };
};

type CachedMembership = {
  snapshotId: string;
  contains: boolean;
  checkedAt: number;
};

const MAX_CACHED_TRACKS = 25;
const MEMBERSHIP_CACHE_TTL_MS = 60_000;
// Bounded in-memory cache of (trackUri -> playlistId -> { snapshotId, contains }).
// Never retains track objects; skips re-scanning playlists whose snapshot_id is unchanged.
const membershipCache = new Map<string, Map<string, CachedMembership>>();

export function invalidatePlaylistMembershipCache(trackUri?: string, playlistId?: string) {
  if (!trackUri) {
    membershipCache.clear();
    return;
  }
  if (!playlistId) {
    membershipCache.delete(trackUri);
    return;
  }
  membershipCache.get(trackUri)?.delete(playlistId);
}

function getCachedPlaylistMap(trackUri: string): Map<string, CachedMembership> {
  let map = membershipCache.get(trackUri);
  if (map) {
    membershipCache.delete(trackUri);
    membershipCache.set(trackUri, map);
    return map;
  }
  if (membershipCache.size >= MAX_CACHED_TRACKS) {
    const oldestKey = membershipCache.keys().next().value;
    if (oldestKey !== undefined) membershipCache.delete(oldestKey);
  }
  map = new Map();
  membershipCache.set(trackUri, map);
  return map;
}

export function usePlaylistsContainingTrack({ playlists, trackUri, options }: UsePlaylistsContainingTrackProps) {
  const abortable = useRef<AbortController | null>(null);
  const playlistEntries = playlists.flatMap((playlist) =>
    playlist.id ? [{ id: playlist.id, snapshotId: playlist.snapshot_id }] : [],
  );

  const { data, isLoading, revalidate } = usePromise(
    async (entries: { id: string; snapshotId?: string }[], uri: string) => {
      const signal = abortable.current?.signal;
      const containingIds: string[] = [];
      const trackCache = getCachedPlaylistMap(uri);
      const now = Date.now();
      let hasError = false;

      // These consumers display membership across the catalog. Walk it sequentially;
      // each check discards its page before fetching the next one.
      for (const { id, snapshotId } of entries) {
        signal?.throwIfAborted();
        const cached = snapshotId ? trackCache.get(id) : undefined;
        if (cached && cached.snapshotId === snapshotId && now - cached.checkedAt < MEMBERSHIP_CACHE_TTL_MS) {
          if (cached.contains) containingIds.push(id);
          continue;
        }
        try {
          const contains = await playlistContainsTrack(id, uri, signal);
          if (snapshotId) {
            trackCache.set(id, { snapshotId, contains, checkedAt: Date.now() });
          }
          if (contains) containingIds.push(id);
        } catch (error) {
          // Cancellation ends the whole walk; other failures affect only this playlist.
          signal?.throwIfAborted();
          hasError = true;
          console.error(`Could not check playlist ${id}`, error);
        }
      }
      return { uri, ids: containingIds, hasError };
    },
    [playlistEntries, trackUri ?? ""],
    { execute: options?.execute !== false && playlists.length > 0 && !!trackUri, abortable },
  );

  const revalidateAndInvalidate = useCallback(() => {
    if (trackUri) invalidatePlaylistMembershipCache(trackUri);
    return revalidate();
  }, [revalidate, trackUri]);

  const cachedIds =
    trackUri && (!data || data.uri !== trackUri)
      ? playlistEntries
          .filter(({ id, snapshotId }) => {
            const cached = snapshotId ? membershipCache.get(trackUri)?.get(id) : undefined;
            return (
              cached &&
              cached.snapshotId === snapshotId &&
              Date.now() - cached.checkedAt < MEMBERSHIP_CACHE_TTL_MS &&
              cached.contains
            );
          })
          .map(({ id }) => id)
      : undefined;

  return {
    playlistsContainingTrack: data && data.uri === trackUri ? data.ids : (cachedIds ?? []),
    playlistsContainingTrackError: data && data.uri === trackUri ? data.hasError : false,
    playlistsContainingTrackIsLoading: isLoading,
    playlistsContainingTrackRevalidate: revalidateAndInvalidate,
  };
}
