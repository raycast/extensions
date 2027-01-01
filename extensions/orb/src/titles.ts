import type { Tab } from "./orb";

// Raycast runs the wrong action when two items at one level look the same, so every title shown is made unique.
export function numbered(tabs: Tab[]): { tab: Tab; title: string }[] {
  const used = new Set<string>();
  return tabs.map((tab) => {
    let title = tab.title;
    for (let count = 2; used.has(title); count++) title = `${tab.title} (${count})`;
    used.add(title);
    return { tab, title };
  });
}
