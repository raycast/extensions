import { useRef } from "react";

/// When a list's data was last read, and whether what is on screen right now
/// came from that read or from the cache.
///
/// `useCachedPromise` keeps the previous data on screen while it re-reads
/// (`keepPreviousData`), which is the right behaviour — a list that blanked on
/// every keystroke would be worse — but it means the rows can be stale with
/// nothing saying so. Raycast's loading bar is the only tell, and it is easy to
/// miss on a fast read.
///
/// A ref rather than state: recording the time must not itself cause a render,
/// or every successful read would schedule another one.
export function useFetchedAt(isLoading: boolean) {
  const fetchedAt = useRef<Date | null>(null);
  // A read has finished whenever we are not loading and something has arrived.
  // Called during render deliberately: by the time an effect ran, the list
  // would already have been drawn claiming a staleness it no longer had.
  if (!isLoading) fetchedAt.current = new Date();
  return { fetchedAt: fetchedAt.current, isStale: isLoading };
}

/// "just now", "2m ago", "3h ago" — how long since the list was read.
///
/// Deliberately coarse. A seconds-precise clock in a list accessory reads as
/// something you are meant to watch, and this is only ever meant to answer "is
/// what I am looking at current".
///
/// Rounds up through the half: this reports STALENESS, and a figure that
/// understates it is worse than one that overstates it.
export function freshnessLabel(
  fetchedAt: Date | null,
  isStale: boolean,
  now: Date = new Date(),
): string {
  if (isStale) return "Refreshing…";
  if (!fetchedAt) return "";
  const seconds = Math.max(
    0,
    Math.round((now.getTime() - fetchedAt.getTime()) / 1000),
  );
  if (seconds < 45) return "Updated just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `Updated ${minutes}m ago`;
  return `Updated ${Math.round(minutes / 60)}h ago`;
}
