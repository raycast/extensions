import type { Tab } from "./orb";

// Raycast runs the wrong action when two items at one level look the same, so repeated titles get a number.
export function numbered(tabs: Tab[]): { tab: Tab; title: string }[] {
  const seen = new Map<string, number>();
  return tabs.map((tab) => {
    const count = (seen.get(tab.title) ?? 0) + 1;
    seen.set(tab.title, count);
    return { tab, title: count === 1 ? tab.title : `${tab.title} (${count})` };
  });
}
