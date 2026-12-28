import { Cache } from "@raycast/api";
import type { Story } from "./stories";

const history = new Cache({ namespace: "opportunity-opened" });
const key = "opened-v1";
function opened(): Record<string, number> {
  return JSON.parse(history.get(key) ?? "{}");
}
export function markOpened(story: Story) {
  if (
    !story.sourceChecked ||
    story.channel === "repos" ||
    story.channel === "launches"
  )
    return;
  const previous = opened();
  previous[story.id] = story.sourceChecked;
  const recent = Object.entries(previous)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 300);
  history.set(key, JSON.stringify(Object.fromEntries(recent)));
}

// Raycast paginates this array itself. Empty cells must not shift later columns.
export function fixedPages(columns: Story[][], compact: boolean) {
  const perColumn = compact ? 3 : 1;
  const perPage = columns.length * perColumn;
  if (!perPage) return [];
  const maxPages = Math.min(4, Math.floor(12 / perPage));
  const pages = Math.min(
    maxPages,
    Math.max(1, ...columns.map((c) => Math.ceil(c.length / perColumn))),
  );
  const seen = new Set<string>();
  const read = opened();
  const lists = columns.map((items) =>
    items
      .map((story, index) => ({ story, index }))
      .sort((a, b) => {
        const seenBefore = (post: Story) =>
          post.channel !== "launches" &&
          post.channel !== "repos" &&
          read[post.id] &&
          !(
            ((post.change ?? 0) >= 3 || (post.growth ?? 0) >= 15) &&
            (post.sourceChecked ?? 0) > read[post.id]
          )
            ? 1
            : 0;
        return seenBefore(a.story) - seenBefore(b.story) || a.index - b.index;
      })
      .map((x) => x.story),
  );
  const cells = [];
  for (let page = 0; page < pages; page++) {
    for (const [column, items] of lists.entries()) {
      for (let row = 0; row < perColumn; row++) {
        while (items.length && seen.has(items[0].url)) items.shift();
        const story = items.shift();
        if (story) seen.add(story.url);
        cells.push({ column, page, row, story });
      }
    }
  }
  return cells;
}
