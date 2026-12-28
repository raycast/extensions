import type { BrowserEntry, Profile } from "../types";

// Chromium SNSS v3, components/sessions/core/session_service_commands.cc.
// Only read the URL and UTF-16 title of the selected navigation. Never decode
// page state, form data, referrers or the rest of the navigation history.
function field(bytes: Buffer, offset: number, wide = false) {
  if (offset + 4 > bytes.length) return;
  const size = bytes.readUInt32LE(offset) * (wide ? 2 : 1);
  const start = offset + 4;
  if (start + size > bytes.length) return;
  return {
    value: bytes.toString(wide ? "utf16le" : "utf8", start, start + size),
    next: start + ((size + 3) & ~3),
  };
}

type Navigation = { selected?: number; pages: Map<number, Buffer> };

export class EgoSession {
  private names = new Map<string, string>();
  private marked = new Set<string>();
  private positions = new Map<string, number>();
  private tabs = new Map<string, Navigation>();

  read(command: number, bytes: Buffer) {
    if (command === 16 && bytes.length >= 4) {
      this.tabs.delete(String(bytes.readInt32LE(0)));
      return;
    }
    if (bytes.length < 8) return;
    const pickle = command === 6 || command === 31 || command === 34;
    if (pickle && bytes.readUInt32LE(0) !== bytes.length - 4) return;
    const id = String(bytes.readInt32LE(pickle ? 4 : 0));
    if (command === 31) {
      this.names.set(id, field(bytes, 8)?.value ?? "");
      return;
    }
    if (command === 34) {
      const key = field(bytes, 8);
      if (
        key?.value === "ego.space.created_time" &&
        /^\d+$/.test(field(bytes, key.next)?.value ?? "")
      )
        this.marked.add(id);
      return;
    }
    if (command === 2) {
      this.positions.set(id, bytes.readInt32LE(4));
      return;
    }
    if (![5, 6, 7, 11, 24].includes(command)) return;
    if ((command === 6 || command === 24) && bytes.length < 12) return;
    const index = bytes.readInt32LE(command === 6 ? 8 : 4);
    if (index < 0) return;
    const tab: Navigation = this.tabs.get(id) ?? { pages: new Map() };
    this.tabs.set(id, tab);
    if (command === 6) tab.pages.set(index, bytes);
    else if (command === 7) tab.selected = index;
    else {
      // Back, front or range pruning changes the navigation indexes.
      const first = command === 11 ? 0 : index;
      const count =
        command === 24
          ? bytes.readInt32LE(8)
          : command === 11
            ? index
            : Infinity;
      if (count <= 0) return;
      const pages = new Map<number, Buffer>();
      for (const [i, page] of tab.pages) {
        if (i < first) pages.set(i, page);
        else if (i >= first + count) pages.set(i - count, page);
      }
      tab.pages = pages;
      if (tab.selected !== undefined && tab.selected >= first)
        tab.selected =
          tab.selected >= first + count ? tab.selected - count : undefined;
    }
  }

  windowName(windowId: string) {
    if (this.marked.has(windowId)) return this.names.get(windowId) ?? "";
  }

  backgroundTabs(
    profile: Profile,
    windows: Map<string, string>,
    liveWindows: Set<string>,
    liveTabs: Set<string>,
  ) {
    const entries: BrowserEntry[] = [];
    for (const [tabId, windowId] of windows) {
      if (liveWindows.has(windowId) || liveTabs.has(tabId)) continue;
      const egoWindowName = this.windowName(windowId);
      const tab = this.tabs.get(tabId);
      if (egoWindowName === undefined || tab?.selected === undefined) continue;
      const page = tab.pages.get(tab.selected);
      if (!page) continue;
      const url = field(page, 12);
      const title = url && field(page, url.next, true);
      if (!url?.value || !title || !URL.canParse(url.value)) continue;
      entries.push({
        id: `tab:${tabId}`,
        browserId: "egolite",
        source: "tab",
        tabId,
        windowId,
        profile,
        egoWindowName,
        background: true,
        url: url.value,
        title: title.value.trim() ? title.value : url.value,
      });
    }
    return entries.sort(
      (a, b) =>
        Number(a.windowId) - Number(b.windowId) ||
        (this.positions.get(a.tabId!) ?? 0) -
          (this.positions.get(b.tabId!) ?? 0),
    );
  }
}
