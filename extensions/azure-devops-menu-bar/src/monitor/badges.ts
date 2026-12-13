import type { Snapshot } from "./types.ts";

export function expireNewReviews(snapshot: Snapshot, now = Date.now()): Snapshot {
  const keys = snapshot.newReviewKeys?.filter((key) => (snapshot.newReviewExpires?.[key] ?? Infinity) > now);
  if (
    snapshot.newReviewKeys?.length !== 0 &&
    keys?.length === snapshot.newReviewKeys?.length &&
    Object.keys(snapshot.newReviewExpires ?? {}).every((key) => keys?.includes(key))
  )
    return snapshot;
  const rest = { ...snapshot };
  delete rest.newReviewKeys;
  delete rest.newReviewExpires;
  return {
    ...rest,
    ...(keys?.length && {
      newReviewKeys: keys,
      newReviewExpires: Object.fromEntries(
        keys.flatMap((key) => (snapshot.newReviewExpires?.[key] ? [[key, snapshot.newReviewExpires[key]]] : [])),
      ),
    }),
  };
}

export function observeNewReviews(snapshot: Snapshot, now: number): Snapshot {
  const current = expireNewReviews(snapshot, now);
  if (!current.newReviewKeys?.length) return current;
  return {
    ...current,
    newReviewExpires: Object.fromEntries(
      current.newReviewKeys.map((key) => [key, current.newReviewExpires?.[key] ?? now + 5 * 60_000]),
    ),
  };
}
