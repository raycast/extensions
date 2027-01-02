/** Where a tab sits in Ardia's sidebar. Pure: no imports, so it can be run on its own. */

export type TabLocation = "topApp" | "pinned" | "unpinned";

type SidebarItem = { type: string; id?: string; items?: SidebarItem[] };
type Space = { topApps: SidebarItem[]; pinned: SidebarItem[]; tabs: SidebarItem[] };
/** The parts of `ardia call workspace` read here. */
export type Workspace = { windows: { spaces: Space[] }[] };

function tabIds(items: SidebarItem[]): string[] {
  return items.flatMap((item) => (item.type === "tab" && item.id ? [item.id] : tabIds(item.items ?? [])));
}

export function tabLocations(workspace: Workspace): Map<string, TabLocation> {
  const locations = new Map<string, TabLocation>();
  for (const { topApps, pinned, tabs } of workspace.windows.flatMap((w) => w.spaces)) {
    for (const id of tabIds(topApps)) locations.set(id, "topApp");
    for (const id of tabIds(pinned)) locations.set(id, "pinned");
    for (const id of tabIds(tabs)) locations.set(id, "unpinned");
  }
  return locations;
}

/**
 * The sidebar decides, because `tabs.list` reports no pin for a tab inside a pinned folder or group.
 * A tab the sidebar doesn't list falls back to its own pin.
 */
export function tabLocation(
  tab: { id: string; pinned: string | null },
  locations: Map<string, TabLocation>,
): TabLocation {
  const own = tab.pinned === "tile" ? "topApp" : tab.pinned ? "pinned" : "unpinned";
  return locations.get(tab.id) ?? own;
}

/** A space with no tabs still holds one that never loaded a page. The sidebar doesn't show it. */
export function isBlank(tab: { url: string | null; title: string | null; customTitle: string | null }): boolean {
  return !tab.url && !tab.title && !tab.customTitle;
}
