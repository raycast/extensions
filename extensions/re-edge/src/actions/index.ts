import { PopToRootType, closeMainWindow } from "@raycast/api";
import { spawn } from "child_process";
import {
  activate_tab,
  active_tab,
  close_tab,
  focus_window,
  list_tabs,
  mute_all_playing,
  toggle_mute_tab,
} from "rust:../../rust";
import { DEFAULT_PROFILE_ID } from "../constants";
import { SettingsProfileOpenBehaviour, Tab, TabAudioState } from "../types/interfaces";
import { getAppExecutablePath, isAppInstalled } from "../utils/appUtils";
import { lookupUrlsByTitles } from "../utils/historyLookup";
import { geNotInstalledMessage } from "../utils/messageUtils";
import { readEdgeSessionWindows, SessionTab, SessionWindow } from "../utils/snss";

interface HelperTab {
  index: number;
  title: string;
  selected: boolean;
  audio?: string;
  pinned?: boolean;
}

interface HelperWindow {
  hwnd: number;
  pid: number;
  title: string;
  minimized: boolean;
  activeUrl: string;
  activeTabTitle?: string;
  tabs: HelperTab[];
}

export interface ActiveTabInfo {
  title: string;
  url: string;
}

export interface MuteAllResult {
  mutedCount: number;
  titles: string[];
  uncheckedMinimizedWindows: number;
}

export interface DuplicateCleanupResult {
  closedCount: number;
  duplicateGroups: number;
  skippedCount: number;
  unverifiedSkipped: number;
}

const EDGE_TAB_SUFFIXES = [
  " - Audio playing",
  " - Audio muted",
  " - Playing audio",
  " - Muted",
  " - Video playing in picture-in-picture mode",
  " - Sleeping tab",
  " - Sleeping",
  " - Pinned",
  " - Memory Saver",
];

const MEMORY_USAGE_SUFFIX = /\s+-\s+(?:High\s+)?Memory\s+usage\s+-\s+[\d.,]+\s*(?:B|KB|MB|GB|TB)$/i;
const INACTIVE_TAB_SUFFIX = /\s+-\s+Inactive\s+tab\s+-\s+.*$/i;

function cleanTabTitle(raw: string): string {
  let t = (raw ?? "").replace(/\u200B/g, "").trim();
  let changed = true;
  while (changed) {
    changed = false;
    const stripped = t.replace(MEMORY_USAGE_SUFFIX, "").replace(INACTIVE_TAB_SUFFIX, "").trim();
    if (stripped !== t) {
      t = stripped;
      changed = true;
    }
    for (const suffix of EDGE_TAB_SUFFIXES) {
      if (t.toLowerCase().endsWith(suffix.toLowerCase())) {
        t = t.slice(0, -suffix.length).trim();
        changed = true;
      }
    }
  }
  return t;
}

function parseWindowTitle(winTitle: string): { activeTitle: string; expectedTabCount?: number } {
  let t = (winTitle ?? "").replace(/\u200B/g, "").trim();
  t = t.replace(/\s+-\s+Microsoft\s+Edge(?:\s+(?:Beta|Dev|Canary))?$/i, "").trim();
  const morePagesMatch = t.match(/^(.*?)\s+and\s+(\d+)\s+more\s+pages?(?:\s+-\s+.*)?$/i);
  if (morePagesMatch) {
    return {
      activeTitle: morePagesMatch[1].trim(),
      expectedTabCount: parseInt(morePagesMatch[2], 10) + 1,
    };
  }
  const lastDash = t.lastIndexOf(" - ");
  const activeTitle = lastDash > 0 ? t.slice(0, lastDash).trim() : t;
  return { activeTitle, expectedTabCount: 1 };
}

function normalizeForMatch(s: string): string {
  return cleanTabTitle(s).toLowerCase();
}

function toAudioState(raw?: string): TabAudioState {
  if (raw === "playing" || raw === "muted") return raw;
  return "none";
}

function scoreWindowMatch(hw: HelperWindow, sw: SessionWindow): number {
  let score = 0;

  if (hw.activeUrl) {
    const targetUrl = hw.activeUrl.toLowerCase();
    if (sw.tabs.some((st) => st.url.toLowerCase() === targetUrl)) {
      score += 100;
    }
  }

  if (hw.tabs.length > 0) {
    if (hw.tabs.length === sw.tabs.length) {
      score += 20;
    }
    const sessionTitles = new Set(sw.tabs.map((st) => normalizeForMatch(st.title)).filter(Boolean));
    for (const ht of hw.tabs) {
      const nt = normalizeForMatch(ht.title);
      if (nt && sessionTitles.has(nt)) {
        score += 10;
      }
    }
  } else {
    const parsed = parseWindowTitle(hw.title);
    const activeNorm = normalizeForMatch(parsed.activeTitle);
    if (parsed.expectedTabCount && parsed.expectedTabCount === sw.tabs.length) {
      score += 30;
    }
    if (activeNorm) {
      for (const st of sw.tabs) {
        const sn = normalizeForMatch(st.title);
        if (!sn) continue;
        if (sn === activeNorm) {
          score += st.selected ? 70 : 50;
          break;
        }
      }
    }
  }

  return score;
}

function findSessionUrlForTab(
  uiaTab: HelperTab,
  matchedWindow: SessionWindow | undefined,
  usedSessionTabs: Set<SessionTab>,
): string {
  if (!matchedWindow) return "";

  const targetNorm = normalizeForMatch(uiaTab.title);

  if (targetNorm) {
    const exact = matchedWindow.tabs.find(
      (st) => !usedSessionTabs.has(st) && st.url && normalizeForMatch(st.title) === targetNorm,
    );
    if (exact) {
      usedSessionTabs.add(exact);
      return exact.url;
    }
  }

  const byIndex = matchedWindow.tabs[uiaTab.index];
  if (byIndex && !usedSessionTabs.has(byIndex) && byIndex.url) {
    usedSessionTabs.add(byIndex);
    return byIndex.url;
  }

  return "";
}

/**
 * Normalizes a URL for duplicate comparison while preserving case-sensitive
 * paths, query parameters, and hash routes (such as SPA `#/inbox` vs `#/sent`).
 */
export function normalizeUrlForDedup(url: string): string {
  try {
    const parsed = new URL(url);
    const protocol = parsed.protocol.toLowerCase();
    const hostname = parsed.hostname.toLowerCase();
    const isDefaultPort =
      (protocol === "http:" && parsed.port === "80") || (protocol === "https:" && parsed.port === "443");
    const port = parsed.port && !isDefaultPort ? `:${parsed.port}` : "";
    const pathname = parsed.pathname === "/" ? "" : parsed.pathname;
    return `${protocol}//${hostname}${port}${pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return url.trim();
  }
}

function spawnEdgeDetached(args: string[]): Promise<void> {
  const exePath = getAppExecutablePath();
  return new Promise((resolve, reject) => {
    const child = spawn(exePath, args, {
      detached: true,
      stdio: "ignore",
      windowsHide: false,
    });
    child.once("error", reject);
    child.once("spawn", () => {
      child.unref();
      resolve();
    });
  });
}

export const validateAppIsInstalled = async (): Promise<void> => {
  if (!isAppInstalled()) {
    throw new Error(geNotInstalledMessage());
  }
};

export async function getOpenTabs(): Promise<Tab[]> {
  await validateAppIsInstalled();

  const exePath = getAppExecutablePath();
  const helperWindows: HelperWindow[] = await list_tabs(exePath);

  if (helperWindows.length === 0) {
    return [];
  }

  const sessionWindows = readEdgeSessionWindows();
  const usedSessionWindows = new Set<SessionWindow>();

  const pairedSession = new Map<HelperWindow, SessionWindow>();
  for (const hw of helperWindows) {
    let best: SessionWindow | undefined;
    let bestScore = 0;
    for (const sw of sessionWindows) {
      if (usedSessionWindows.has(sw)) continue;
      const score = scoreWindowMatch(hw, sw);
      if (score > bestScore) {
        bestScore = score;
        best = sw;
      }
    }
    if (best && bestScore >= 40) {
      pairedSession.set(hw, best);
      usedSessionWindows.add(best);
    }
  }

  const draftTabs: {
    title: string;
    url: string;
    urlVerified: boolean;
    winIdx: number;
    tabIndex: number;
    hwnd: number;
    rawTitle: string;
    minimized: boolean;
    selected: boolean;
    audio: TabAudioState;
    pinned: boolean;
  }[] = [];

  helperWindows.forEach((hw, winIdx) => {
    const matchedSw = pairedSession.get(hw);

    if (hw.tabs.length > 0) {
      const usedSessionTabs = new Set<SessionTab>();
      for (const ht of hw.tabs) {
        const displayTitle = cleanTabTitle(ht.title) || ht.title;
        let url = "";
        let urlVerified = false;

        if (ht.selected && hw.activeUrl) {
          url = hw.activeUrl;
          urlVerified = true;
          const match = matchedSw?.tabs.find((st) => st.url.toLowerCase() === url.toLowerCase());
          if (match) usedSessionTabs.add(match);
        } else {
          // Session-derived URLs are kept for display only (not marked live-verified)
          url = findSessionUrlForTab(ht, matchedSw, usedSessionTabs);
        }

        draftTabs.push({
          title: displayTitle,
          url,
          urlVerified,
          winIdx: winIdx + 1,
          tabIndex: ht.index,
          hwnd: hw.hwnd,
          rawTitle: ht.title,
          minimized: hw.minimized,
          selected: ht.selected,
          audio: toAudioState(ht.audio),
          pinned: Boolean(ht.pinned),
        });
      }
    } else if (matchedSw && matchedSw.tabs.length > 0) {
      for (const st of matchedSw.tabs) {
        const displayTitle = cleanTabTitle(st.title) || st.url || "Untitled Tab";
        draftTabs.push({
          title: displayTitle,
          url: st.url,
          urlVerified: false,
          winIdx: winIdx + 1,
          tabIndex: st.index,
          hwnd: hw.hwnd,
          rawTitle: st.title,
          minimized: hw.minimized,
          selected: st.selected,
          audio: "none",
          pinned: false,
        });
      }
    } else {
      const parsed = parseWindowTitle(hw.title);
      const displayTitle = parsed.activeTitle || hw.title;
      draftTabs.push({
        title: displayTitle,
        url: hw.activeUrl || "",
        urlVerified: Boolean(hw.activeUrl),
        winIdx: winIdx + 1,
        tabIndex: 0,
        hwnd: hw.hwnd,
        rawTitle: displayTitle,
        minimized: hw.minimized,
        selected: true,
        audio: "none",
        pinned: false,
      });
    }
  });

  // Enrich background tabs for display only using Edge's History SQLite DB (urlVerified stays false)
  const missingTitles = draftTabs.filter((t) => !t.url && t.title).map((t) => t.title);
  if (missingTitles.length > 0) {
    const historyUrls = await lookupUrlsByTitles(missingTitles);
    for (const item of draftTabs) {
      if (!item.url && item.title) {
        const found = historyUrls.get(item.title.trim().toLowerCase());
        if (found) {
          item.url = found;
          item.urlVerified = false;
        }
      }
    }
  }

  return draftTabs.map(
    (t) =>
      new Tab(
        t.title,
        t.url,
        "",
        t.winIdx,
        t.tabIndex,
        t.hwnd,
        t.rawTitle,
        t.minimized,
        t.selected,
        t.audio,
        t.pinned,
        t.urlVerified,
      ),
  );
}

export async function openNewTab({
  url,
  query,
  profileCurrent,
  profileOriginal = DEFAULT_PROFILE_ID,
  openTabInProfile,
}: {
  url?: string;
  query?: string;
  profileCurrent: string;
  profileOriginal?: string;
  openTabInProfile: SettingsProfileOpenBehaviour;
}): Promise<void> {
  await validateAppIsInstalled();

  const targetUrl = url
    ? url
    : query
      ? `https://www.google.com/search?q=${encodeURIComponent(query)}`
      : "edge://newtab";

  const args: string[] = [];
  switch (openTabInProfile) {
    case SettingsProfileOpenBehaviour.ProfileCurrent:
      if (profileCurrent) args.push(`--profile-directory=${profileCurrent}`);
      break;
    case SettingsProfileOpenBehaviour.ProfileOriginal:
      if (profileOriginal) args.push(`--profile-directory=${profileOriginal}`);
      break;
    case SettingsProfileOpenBehaviour.Default:
    default:
      break;
  }
  args.push(targetUrl);

  await spawnEdgeDetached(args);
  await closeMainWindow({ clearRootSearch: true, popToRootType: PopToRootType.Immediate });
}

export async function openInPrivateWindow({ url, query }: { url?: string; query?: string } = {}): Promise<void> {
  await validateAppIsInstalled();

  const args = ["--inprivate"];
  if (url) {
    args.push(url);
  } else if (query) {
    args.push(`https://www.google.com/search?q=${encodeURIComponent(query)}`);
  }

  await spawnEdgeDetached(args);
  await closeMainWindow({ clearRootSearch: true, popToRootType: PopToRootType.Immediate });
}

export async function launchWorkspace(profile: string, workspaceId: string): Promise<void> {
  await validateAppIsInstalled();
  await spawnEdgeDetached([`--profile-directory=${profile}`, `--launch-workspace=${workspaceId}`]);
}

export async function setActiveTab(tab: Tab): Promise<void> {
  await validateAppIsInstalled();
  await activate_tab(tab.hwnd, tab.tabIndex, tab.rawTitle || tab.title);
}

export async function focusWindow(hwnd: number): Promise<void> {
  await validateAppIsInstalled();
  await focus_window(hwnd);
}

export async function closeTab(tab: Tab): Promise<void> {
  await validateAppIsInstalled();
  await close_tab(tab.hwnd, tab.tabIndex, tab.rawTitle || tab.title);
}

export async function toggleMuteTab(tab: Tab): Promise<{ muted: boolean }> {
  await validateAppIsInstalled();
  const res = await toggle_mute_tab(tab.hwnd, tab.tabIndex, tab.rawTitle || tab.title);
  return { muted: Boolean(res.muted) };
}

export async function muteAllPlayingTabs(): Promise<MuteAllResult> {
  await validateAppIsInstalled();
  const res = await mute_all_playing(getAppExecutablePath());
  return {
    mutedCount: Number(res.mutedCount ?? 0),
    titles: Array.isArray(res.titles) ? res.titles : [],
    uncheckedMinimizedWindows: Number(res.uncheckedMinimizedWindows ?? 0),
  };
}

/**
 * Closes duplicate open tabs only when their live URL has been directly confirmed.
 * Never closes pinned tabs, active (selected) tabs, or tabs with guessed/history URLs.
 */
export async function closeDuplicateTabs(): Promise<DuplicateCleanupResult> {
  const tabs = await getOpenTabs();
  if (tabs.length < 2) {
    return { closedCount: 0, duplicateGroups: 0, skippedCount: 0, unverifiedSkipped: 0 };
  }

  const groups = new Map<string, Tab[]>();
  let unverifiedSkipped = 0;

  for (const tab of tabs) {
    if (!tab.urlVerified || !tab.url) {
      unverifiedSkipped++;
      continue;
    }
    if (/^(edge|chrome):\/\/newtab\/?$/i.test(tab.url) || tab.url === "about:blank") {
      continue;
    }
    const key = normalizeUrlForDedup(tab.url);
    const list = groups.get(key) ?? [];
    list.push(tab);
    groups.set(key, list);
  }

  const toClose: Tab[] = [];
  let duplicateGroups = 0;

  for (const group of groups.values()) {
    if (group.length < 2) continue;
    duplicateGroups++;
    // Keep pinned and selected tabs first, otherwise keep the earliest tab
    const sorted = [...group].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      if (a.selected !== b.selected) return a.selected ? -1 : 1;
      if (a.windowsIndex !== b.windowsIndex) return a.windowsIndex - b.windowsIndex;
      return a.tabIndex - b.tabIndex;
    });
    // Never close pinned or currently selected (active) tabs
    for (let i = 1; i < sorted.length; i++) {
      if (!sorted[i].pinned && !sorted[i].selected) {
        toClose.push(sorted[i]);
      }
    }
  }

  toClose.sort((a, b) => {
    if (a.hwnd !== b.hwnd) return a.hwnd - b.hwnd;
    return b.tabIndex - a.tabIndex;
  });

  let closedCount = 0;
  let skippedCount = 0;
  for (const tab of toClose) {
    try {
      await closeTab(tab);
      closedCount++;
    } catch {
      skippedCount++;
    }
  }

  return { closedCount, duplicateGroups, skippedCount, unverifiedSkipped };
}

export async function getActiveTabInfo(): Promise<ActiveTabInfo> {
  await validateAppIsInstalled();

  const exePath = getAppExecutablePath();
  const res = await active_tab(exePath);

  if (!res.found) {
    throw new Error("No open Microsoft Edge window found");
  }

  const fallbackTitle = res.activeTabTitle || (res.title ? parseWindowTitle(res.title).activeTitle : "");

  if (res.url) {
    return {
      title: fallbackTitle || res.url,
      url: res.url,
    };
  }

  // Only fall back to a session file if a session window demonstrably matches the requested window's title & tab count
  const sessionWindows = readEdgeSessionWindows();
  if (sessionWindows.length > 0 && res.title) {
    const parsed = parseWindowTitle(res.title);
    const activeNorm = normalizeForMatch(parsed.activeTitle);
    if (activeNorm) {
      let bestMatch: { title: string; url: string; score: number } | undefined;
      for (const sw of sessionWindows) {
        const countMatches = !parsed.expectedTabCount || parsed.expectedTabCount === sw.tabs.length;
        const selectedTab = sw.tabs.find((st) => st.selected);
        if (selectedTab?.url && normalizeForMatch(selectedTab.title) === activeNorm) {
          const score = countMatches ? 100 : 70;
          if (!bestMatch || score > bestMatch.score) {
            bestMatch = {
              title: cleanTabTitle(selectedTab.title) || fallbackTitle || selectedTab.url,
              url: selectedTab.url,
              score,
            };
          }
        }
      }
      if (bestMatch) {
        return { title: bestMatch.title, url: bestMatch.url };
      }
    }
  }

  throw new Error("Could not read the active tab URL from Microsoft Edge");
}

export async function getActiveTabUrl(): Promise<string> {
  const info = await getActiveTabInfo();
  return info.url;
}
