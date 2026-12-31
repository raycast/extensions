export type Tab = { liveId?: string; unloaded?: boolean; id: number; space: number; group: number | null; title: string; url: string; pin?: boolean };
type Group = { id: number; space: number; name: string; parent?: number; parent_group?: number; group?: number };
export type Sidebar = {
  spaces: { id: number; active: number }[];
  groups: Group[];
  group_styles?: Record<number, { color?: number }>;
  tabs: Tab[];
};

export function groupTabs(sidebar: Sidebar, spaceId: number) {
  const space = sidebar.spaces.find((item) => item.id === spaceId);
  if (!space) throw new Error("Current space unavailable. Refresh to try again.");
  const groups = new Map(sidebar.groups.filter((g) => g.space === spaceId).map((g) => [g.id, g]));
  const sections = new Map<number | null, { title: string; color?: string; tabs: Tab[] }>();

  for (const tab of sidebar.tabs) {
    if (tab.space !== spaceId) continue;
    let group = groups.get(tab.group ?? -1);
    const key = group?.id ?? null;
    if (!sections.has(key)) {
      const path: string[] = [];
      let color: string | undefined;
      const visited = new Set<number>();
      while (group && !visited.has(group.id)) {
        visited.add(group.id);
        const rgb = sidebar.group_styles?.[group.id]?.color;
        if (!color && typeof rgb === "number" && Number.isInteger(rgb) && rgb >= 0 && rgb <= 0xffffff) {
          color = "#" + rgb.toString(16).padStart(6, "0");
        }
        path.unshift(group.name || "Untitled Group");
        group = groups.get(group.parent ?? group.parent_group ?? group.group ?? -1);
      }
      sections.set(key, { title: path.join(" › ") || "Ungrouped", color, tabs: [] });
    }
    sections.get(key)!.tabs.push(tab);
  }
  return { active: space.active, sections: Array.from(sections) };
}

type LiveTab = {
  id: string;
  space?: { id: number };
  title: string;
  url: string;
  pinned: boolean;
  shown: boolean;
  active: boolean;
  agent?: boolean;
};

// CLI IDs and sidebar IDs are unrelated. Consume each match only once,
// including when several tabs share a URL.
export function reconcileTabs(sidebar: Sidebar, spaceId: number, count: number, live: LiveTab[]) {
  const saved = sidebar.tabs.filter(t => t.space === spaceId);
  const pending = live.filter(t => t.space?.id === spaceId && (!t.agent || t.shown));
  const matches = new Map<number, LiveTab>();
  const selected = sidebar.spaces.find(s => s.id === spaceId)?.active;
  for (const exact of [true, false]) {
    for (const tab of saved) {
      if (matches.has(tab.id)) continue;
      const index = pending.findIndex(t => t.url === tab.url &&
        (!exact || (t.title === tab.title && t.shown === (tab.id === selected))));
      if (index >= 0) matches.set(tab.id, pending.splice(index, 1)[0]);
    }
  }

  // A navigation can change both the URL and title before the sidebar is saved.
  const stale = saved.find(t => t.id === selected && !matches.has(t.id) && !t.unloaded);
  const shown = pending.findIndex(t => t.shown);
  if (stale && shown >= 0 && saved.length === count) matches.set(stale.id, pending.splice(shown, 1)[0]);

  const missing = saved.filter(t => !matches.has(t.id)).sort((a, b) => Number(!!b.unloaded) - Number(!!a.unloaded));
  const keep = new Set(missing.slice(0, Math.max(0, count - matches.size - pending.length)));
  let active = selected;
  function merge(tab: Tab, item: LiveTab): Tab {
    if (item.shown || item.active) active = tab.id;
    return { ...tab, liveId: item.id, title: item.title || tab.title, url: item.url, pin: item.pinned };
  }
  const tabs = saved.filter(t => matches.has(t.id) || keep.has(t))
    .map(t => matches.has(t.id) ? merge(t, matches.get(t.id)!) : t);
  pending.forEach((item, index) => {
    tabs.push(merge({ id: -1 - index, space: spaceId, group: null, title: "", url: "" }, item));
  });
  return { tabs, active };
}
