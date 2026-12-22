import { runAppleScript } from "@raycast/utils";
import fs from "fs";
import os from "os";
import path from "path";
import type { SearchableItem } from "./pinyin-search";

const EDGE_BASE = path.join(os.homedir(), "Library", "Application Support", "Microsoft Edge");

export interface EdgeProfileInfo {
  dir: string;
  name: string;
}

async function runJXA(script: string): Promise<string> {
  return (await runAppleScript(script, { language: "JavaScript" })).trim();
}

export async function getEdgeTabs(): Promise<{ tabs: SearchableItem[]; error?: string }> {
  const script = `
    const app = Application("Microsoft Edge");
    if (!app.running()) {
      JSON.stringify([]);
    } else {
      const out = [];
      const wins = app.windows();
      for (let wi = 0; wi < wins.length; wi++) {
        const w = wins[wi];
        const winId = w.id();
        const activeIdx = w.activeTabIndex();
        const tabs = w.tabs();
        for (let ti = 0; ti < tabs.length; ti++) {
          const t = tabs[ti];
          out.push({
            windowId: winId,
            windowIndex: wi,
            tabId: String(t.id()),
            tabIndex: ti + 1,
            active: (ti + 1) === activeIdx,
            currentWindow: wi === 0,
            title: t.title() || t.url() || "New Tab",
            url: t.url() || ""
          });
        }
      }
      JSON.stringify(out);
    }
  `;

  try {
    const raw = await runJXA(script);
    if (!raw) return { tabs: [] };
    const parsed = JSON.parse(raw) as Array<{
      windowId: number;
      windowIndex: number;
      tabId: string;
      tabIndex: number;
      active: boolean;
      currentWindow: boolean;
      title: string;
      url: string;
    }>;
    const tabs: SearchableItem[] = parsed.map((t) => ({
      type: "tab",
      id: `tab:${t.windowId}:${t.tabId}`,
      title: t.title,
      url: t.url,
      folderPath: "",
      windowId: t.windowId,
      windowIndex: t.windowIndex,
      tabId: t.tabId,
      tabIndex: t.tabIndex,
      active: t.active,
      currentWindow: t.currentWindow,
    }));
    return { tabs };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { tabs: [], error: msg };
  }
}

interface BookmarkNode {
  type?: string;
  id?: string;
  name?: string;
  url?: string;
  date_added?: string;
  children?: BookmarkNode[];
}

function getProfileDisplayNames(): Record<string, string> {
  const map: Record<string, string> = {};
  try {
    const localStatePath = path.join(EDGE_BASE, "Local State");
    const raw = fs.readFileSync(localStatePath, "utf8");
    const data = JSON.parse(raw) as {
      profile?: { info_cache?: Record<string, { name?: string }> };
    };
    const cache = data.profile?.info_cache || {};
    for (const [dir, info] of Object.entries(cache)) {
      if (info?.name) map[dir] = info.name;
    }
  } catch {
    // Fallback to folder names
  }
  return map;
}

function walkBookmarks(
  node: BookmarkNode | undefined,
  trail: string[],
  profile: EdgeProfileInfo,
  out: SearchableItem[],
) {
  if (!node) return;
  if (node.type === "url" && node.url) {
    out.push({
      type: "bookmark",
      id: `bm:${profile.dir}:${node.id || out.length}`,
      title: node.name || node.url,
      url: node.url,
      folderPath: trail.join(" / "),
      profileDir: profile.dir,
      profileName: profile.name,
      dateAdded: node.date_added ? Number(node.date_added) : 0,
    });
    return;
  }
  if (Array.isArray(node.children)) {
    const nextTrail = node.name ? trail.concat(node.name) : trail;
    for (const child of node.children) {
      walkBookmarks(child, nextTrail, profile, out);
    }
  }
}

export function getEdgeBookmarks(): { bookmarks: SearchableItem[]; profiles: EdgeProfileInfo[] } {
  const bookmarks: SearchableItem[] = [];
  const profiles: EdgeProfileInfo[] = [];

  if (!fs.existsSync(EDGE_BASE)) return { bookmarks, profiles };

  const displayNames = getProfileDisplayNames();
  const entries = fs.readdirSync(EDGE_BASE, { withFileTypes: true });
  const profileDirs = entries
    .filter((e) => e.isDirectory() && (e.name === "Default" || e.name.startsWith("Profile ")))
    .map((e) => e.name)
    .sort((a, b) => (a === "Default" ? -1 : b === "Default" ? 1 : a.localeCompare(b)));

  for (const dir of profileDirs) {
    const bmPath = path.join(EDGE_BASE, dir, "Bookmarks");
    if (!fs.existsSync(bmPath)) continue;
    try {
      const raw = fs.readFileSync(bmPath, "utf8");
      const json = JSON.parse(raw) as { roots?: Record<string, BookmarkNode> };
      const profile: EdgeProfileInfo = {
        dir,
        name: displayNames[dir] || dir,
      };
      const before = bookmarks.length;
      for (const rootNode of Object.values(json.roots || {})) {
        walkBookmarks(rootNode, [], profile, bookmarks);
      }
      if (bookmarks.length > before) {
        profiles.push(profile);
      }
    } catch {
      // Skip unreadable profile
    }
  }

  return { bookmarks, profiles };
}

export async function focusEdgeTab(windowId: number, tabId: string): Promise<void> {
  const safeTabId = JSON.stringify(tabId);
  const script = `
    const app = Application("Microsoft Edge");
    if (!app.running()) {
      throw new Error("Microsoft Edge is not running.");
    }
    const targetWinId = ${Number(windowId)};
    const targetTabId = ${safeTabId};
    const wins = app.windows();
    let matchedWin = null;
    let matchedIndex = -1;
    for (let wi = 0; wi < wins.length; wi++) {
      const w = wins[wi];
      if (w.id() === targetWinId) {
        const tabs = w.tabs();
        for (let ti = 0; ti < tabs.length; ti++) {
          if (String(tabs[ti].id()) === targetTabId) {
            matchedWin = w;
            matchedIndex = ti + 1;
            break;
          }
        }
        break;
      }
    }
    if (!matchedWin || matchedIndex < 1) {
      throw new Error("The selected tab is no longer open.");
    }
    app.activate();
    matchedWin.activeTabIndex = matchedIndex;
    matchedWin.index = 1;
  `;
  await runJXA(script);
}

export async function closeEdgeTab(windowId: number, tabId: string): Promise<void> {
  const safeTabId = JSON.stringify(tabId);
  const script = `
    const app = Application("Microsoft Edge");
    if (!app.running()) {
      throw new Error("Microsoft Edge is not running.");
    }
    const targetWinId = ${Number(windowId)};
    const targetTabId = ${safeTabId};
    const wins = app.windows();
    let closed = false;
    for (let wi = 0; wi < wins.length; wi++) {
      const w = wins[wi];
      if (w.id() === targetWinId) {
        const tabs = w.tabs();
        for (let ti = 0; ti < tabs.length; ti++) {
          if (String(tabs[ti].id()) === targetTabId) {
            tabs[ti].close();
            closed = true;
            break;
          }
        }
        break;
      }
    }
    if (!closed) {
      throw new Error("The selected tab is no longer open.");
    }
  `;
  await runJXA(script);
}

export async function openInEdge(url: string, inCurrentTab = false): Promise<void> {
  const safeUrl = JSON.stringify(url);
  const script = inCurrentTab
    ? `
      const app = Application("Microsoft Edge");
      app.activate();
      if (app.windows().length === 0) {
        app.Window().make();
      }
      const w = app.windows[0];
      w.activeTab.url = ${safeUrl};
    `
    : `
      const app = Application("Microsoft Edge");
      app.activate();
      if (app.windows().length === 0) {
        const w = app.Window().make();
        w.activeTab.url = ${safeUrl};
      } else {
        const w = app.windows[0];
        const tab = app.Tab({ url: ${safeUrl} });
        w.tabs.push(tab);
      }
    `;
  await runJXA(script);
}
