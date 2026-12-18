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

export function publicPicks(posts: Story[], pageSize: 3 | 4) {
  const read = opened();
  function priority(p: Story) {
    if (p.channel === "launches") return 0;
    const seen = read[p.id];
    const rising = (p.change ?? 0) >= 3 || (p.growth ?? 0) >= 15;
    if (!seen || (rising && (p.sourceChecked ?? 0) > seen)) return 0;
    return 1;
  }
  // Keep a spot in each group for the podium, independent of reading history.
  const repos = posts.filter((p) => p.channel === "repos");
  const byRead = posts
    .filter((p) => p.channel !== "repos")
    .sort((a, b) => priority(a) - priority(b));
  const first = [
    byRead.find((s) => s.channel === "pain"),
    byRead.find((s) => s.channel === "switching"),
    byRead.find((s) => s.channel === "launches"),
    byRead.find((s) => s.channel === "requests"),
  ].filter((s): s is Story => !!s);
  const picks = [...first, ...byRead.filter((s) => !first.includes(s))];
  repos
    .slice(0, 3)
    .forEach((repo, i) => picks.splice(2 + i * pageSize, 0, repo));
  picks.push(...repos.slice(3));
  return picks.slice(0, 3 * pageSize);
}
