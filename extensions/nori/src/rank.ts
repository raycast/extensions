import type { Music } from "./nori";

export function rank(items: Music[], query: string, kind: string) {
  const matches = items.filter((item) => kind === "all" || item.kind === kind);
  if (!query) return matches;
  const needle = query.toLowerCase();
  function score(item: Music) {
    const title = item.title.toLowerCase();
    return title === needle
      ? 0
      : title.startsWith(needle)
        ? 1
        : title.includes(needle)
          ? 2
          : 3;
  }
  const pinned = (item: Music) => item.kind !== "song" && item.pinned;
  const pins = matches.filter(pinned);
  const rest = matches
    .filter((item) => !pinned(item))
    .sort((a, b) => score(a) - score(b));
  // Surface one hit per kind, keeping the server order for equally good matches.
  const seen = new Set(pins.map((item) => item.kind));
  const first: Music[] = [],
    more: Music[] = [];
  for (const item of rest) {
    (seen.has(item.kind) ? more : first).push(item);
    seen.add(item.kind);
  }
  return [...pins, ...first, ...more];
}
