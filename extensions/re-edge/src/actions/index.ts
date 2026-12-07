import { PopToRootType, closeMainWindow, popToRoot } from "@raycast/api";
import { spawn } from "child_process";
import { DEFAULT_PROFILE_ID } from "../constants";
import { SettingsProfileOpenBehaviour, Tab, TabAudioState } from "../types/interfaces";
import { getAppExecutablePath, isAppInstalled } from "../utils/appUtils";
import { runHelper } from "../utils/helper";
import { lookupUrlsByTitles } from "../utils/historyLookup";
import { geNotInstalledMessage } from "../utils/messageUtils";
import { readEdgeSessionWindows, SessionTab, SessionWindow } from "../utils/snss";

interface HelperTab {
  index: number;
  title: string;
  selected: boolean;
  audio?: TabAudioState;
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

interface HelperActiveTabResult {
  found: boolean;
  hwnd?: number;
  title?: string;
  activeTabTitle?: string;
  minimized?: boolean;
  url?: string;
}

export interface ActiveTabInfo {
  title: string;
  url: string;
}

export interface MuteAllResult {
  mutedCount: number;
  titles: string[];
}

export interface DuplicateCleanupResult {
  closedCount: number;
  duplicateGroups: number;
  skippedCount: number;
}

const EDGE_TAB_SUFFIXES = [
  " - Audio playing",
  " - Audio muted",
  " - Playing audio",
  " - Muted",
  " - Sleeping tab",
  " - Sleeping",
  " - Pinned",
  " - Memory Saver",
];

const MEMORY_USAGE_SUFFIX = /\s+-\s+(?:High\s+)?Memory\s+usage\s+-\s+[\d.,]+\s*(?:B|KB|MB|GB|TB)$/i;

function cleanTabTitle(raw: string): string {
  let t = (raw ?? "").replace(/\u200B/g, "").trim();
  let changed = true;
  while (changed) {
    changed = false;
    const stripped = t.replace(MEMORY_USAGE_SUFFIX, "").trim();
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
        } else if (sn.startsWith(activeNorm) || activeNorm.startsWith(sn)) {
          score += 35;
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

  if (targetNorm) {
    const partial = matchedWindow.tabs.find((st) => {
      if (usedSessionTabs.has(st) || !st.url) return false;
      const sn = normalizeForMatch(st.title);
      return sn.length > 0 && (sn.startsWith(targetNorm) || targetNorm.startsWith(sn));
    });
    if (partial) {
      usedSessionTabs.add(partial);
      return partial.url;
    }
  }

  const byIndex = matchedWindow.tabs[uiaTab.index];
  if (byIndex && !usedSessionTabs.has(byIndex) && byIndex.url) {
    usedSessionTabs.add(byIndex);
    return byIndex.url;
  }

  return "";
}

function normalizeUrlForDedup(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.hash = "";
    return parsed.toString().replace(/\/+$/, "").toLowerCase();
  } catch {
    return url.trim().replace(/\/+$/, "").toLowerCase();
  }
}

export const validateAppIsInstalled = async (): Promise<void> => {
  if (!isAppInstalled()) {
    throw new Error(geNotInstalledMessage());
  }
};

export async function getOpenTabs(): Promise<Tab[]> {
  await validateAppIsInstalled();

  const exePath = getAppExecutablePath();
  const raw = await runHelper(["list-tabs", exePath]);
  const helperWindows: HelperWindow[] = raw ? JSON.parse(raw) : [];

  if (helperWindows.length === 0) {
    return [];
  }

  const sessionWindows = readEdgeSessionWindows();
  const usedSessionWindows = new Set<SessionWindow>();

  const pairedSession = new Map<HelperWindow, SessionWindow>();
  if (helperWindows.length === 1 && sessionWindows.length === 1) {
    pairedSession.set(helperWindows[0], sessionWindows[0]);
    usedSessionWindows.add(sessionWindows[0]);
  } else {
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
      if (best && bestScore >= 20) {
        pairedSession.set(hw, best);
        usedSessionWindows.add(best);
      }
    }
  }

  const draftTabs: {
    title: string;
    url: string;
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
        if (ht.selected && hw.activeUrl) {
          url = hw.activeUrl;
          const match = matchedSw?.tabs.find((st) => st.url.toLowerCase() === url.toLowerCase());
          if (match) usedSessionTabs.add(match);
        } else {
          url = findSessionUrlForTab(ht, matchedSw, usedSessionTabs);
        }

        draftTabs.push({
          title: displayTitle,
          url,
          winIdx: winIdx + 1,
          tabIndex: ht.index,
          hwnd: hw.hwnd,
          rawTitle: ht.title,
          minimized: hw.minimized,
          selected: ht.selected,
          audio: ht.audio ?? "none",
          pinned: Boolean(ht.pinned),
        });
      }
    } else if (matchedSw && matchedSw.tabs.length > 0) {
      for (const st of matchedSw.tabs) {
        const displayTitle = cleanTabTitle(st.title) || st.url || "Untitled Tab";
        draftTabs.push({
          title: displayTitle,
          url: st.url,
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

  // Enrich any remaining background tabs missing URLs from Edge's History SQLite DB
  const missingTitles = draftTabs.filter((t) => !t.url && t.title).map((t) => t.title);
  if (missingTitles.length > 0) {
    const historyUrls = await lookupUrlsByTitles(missingTitles);
    for (const item of draftTabs) {
      if (!item.url && item.title) {
        const found = historyUrls.get(item.title.trim().toLowerCase());
        if (found) item.url = found;
      }
    }
  }

  return draftTabs.map(
    (t) =>
      new Tab(t.title, t.url, "", t.winIdx, t.tabIndex, t.hwnd, t.rawTitle, t.minimized, t.selected, t.audio, t.pinned),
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
  setTimeout(() => {
    popToRoot({ clearSearchBar: true });
  }, 3000);

  await Promise.all([
    closeMainWindow({ clearRootSearch: true, popToRootType: PopToRootType.Suspended }),
    validateAppIsInstalled(),
  ]);

  const exePath = getAppExecutablePath();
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

  const child = spawn(exePath, args, {
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  });
  child.unref();
}

export async function openInPrivateWindow({ url, query }: { url?: string; query?: string } = {}): Promise<void> {
  await Promise.all([
    closeMainWindow({ clearRootSearch: true, popToRootType: PopToRootType.Suspended }),
    validateAppIsInstalled(),
  ]);

  const exePath = getAppExecutablePath();
  const args = ["--inprivate"];
  if (url) {
    args.push(url);
  } else if (query) {
    args.push(`https://www.google.com/search?q=${encodeURIComponent(query)}`);
  }

  const child = spawn(exePath, args, {
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  });
  child.unref();
}

export async function launchWorkspace(profile: string, workspaceId: string): Promise<void> {
  await validateAppIsInstalled();
  const exePath = getAppExecutablePath();
  const child = spawn(exePath, [`--profile-directory=${profile}`, `--launch-workspace=${workspaceId}`], {
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  });
  child.unref();
}

export async function setActiveTab(tab: Tab): Promise<void> {
  await validateAppIsInstalled();
  await runHelper(["activate", String(tab.hwnd), String(tab.tabIndex), tab.rawTitle || tab.title]);
}

export async function focusWindow(hwnd: number): Promise<void> {
  await validateAppIsInstalled();
  await runHelper(["focus-window", String(hwnd)]);
}

export async function closeTab(tab: Tab): Promise<void> {
  await validateAppIsInstalled();
  await runHelper(["close-tab", String(tab.hwnd), String(tab.tabIndex), tab.rawTitle || tab.title]);
}

export async function toggleMuteTab(tab: Tab): Promise<{ muted: boolean }> {
  await validateAppIsInstalled();
  const raw = await runHelper(["toggle-mute", String(tab.hwnd), String(tab.tabIndex), tab.rawTitle || tab.title]);
  const parsed = raw ? JSON.parse(raw) : {};
  return { muted: Boolean(parsed.muted) };
}

export async function muteAllPlayingTabs(): Promise<MuteAllResult> {
  await validateAppIsInstalled();
  const raw = await runHelper(["mute-all", getAppExecutablePath()]);
  const parsed = raw ? JSON.parse(raw) : {};
  return {
    mutedCount: Number(parsed.mutedCount ?? 0),
    titles: Array.isArray(parsed.titles) ? parsed.titles : [],
  };
}

export async function closeDuplicateTabs(): Promise<DuplicateCleanupResult> {
  const tabs = await getOpenTabs();
  if (tabs.length < 2) {
    return { closedCount: 0, duplicateGroups: 0, skippedCount: 0 };
  }

  // Group tabs by normalized URL (falling back to cleaned title only if URL is absent and title isn't generic)
  const groups = new Map<string, Tab[]>();
  for (const tab of tabs) {
    let key = "";
    if (tab.url && !/^(edge|chrome):\/\/newtab\/?$/i.test(tab.url) && tab.url !== "about:blank") {
      key = `url:${normalizeUrlForDedup(tab.url)}`;
    } else if (tab.title && tab.title.toLowerCase() !== "new tab" && tab.title.toLowerCase() !== "untitled") {
      key = `title:${tab.title.trim().toLowerCase()}`;
    }
    if (!key) continue;
    const list = groups.get(key) ?? [];
    list.push(tab);
    groups.set(key, list);
  }

  const toClose: Tab[] = [];
  let duplicateGroups = 0;

  for (const group of groups.values()) {
    if (group.length < 2) continue;
    duplicateGroups++;
    // Keep the pinned or selected tab first, otherwise the earliest tab
    const sorted = [...group].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      if (a.selected !== b.selected) return a.selected ? -1 : 1;
      if (a.windowsIndex !== b.windowsIndex) return a.windowsIndex - b.windowsIndex;
      return a.tabIndex - b.tabIndex;
    });
    // Close everything except sorted[0], skipping pinned tabs
    for (let i = 1; i < sorted.length; i++) {
      if (!sorted[i].pinned) {
        toClose.push(sorted[i]);
      }
    }
  }

  // Close from highest tabIndex to lowest per window so indices stay valid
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

  return { closedCount, duplicateGroups, skippedCount };
}

export async function getActiveTabInfo(): Promise<ActiveTabInfo> {
  await validateAppIsInstalled();

  const exePath = getAppExecutablePath();
  const raw = await runHelper(["active-tab", exePath]);
  const res: HelperActiveTabResult = raw ? JSON.parse(raw) : { found: false };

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

  // Fallback when all Edge windows are minimized
  const sessionWindows = readEdgeSessionWindows();
  if (sessionWindows.length > 0 && res.title) {
    const parsed = parseWindowTitle(res.title);
    const activeNorm = normalizeForMatch(parsed.activeTitle);
    for (const sw of sessionWindows) {
      const match =
        sw.tabs.find((st) => st.url && normalizeForMatch(st.title) === activeNorm) ??
        sw.tabs.find((st) => st.selected && st.url);
      if (match?.url) {
        return {
          title: cleanTabTitle(match.title) || fallbackTitle || match.url,
          url: match.url,
        };
      }
    }
  }

  if (fallbackTitle) {
    const historyUrls = await lookupUrlsByTitles([fallbackTitle]);
    const url = historyUrls.get(fallbackTitle.trim().toLowerCase());
    if (url) {
      return { title: fallbackTitle, url };
    }
  }

  throw new Error("Could not read the active tab URL from Microsoft Edge");
}

export async function getActiveTabUrl(): Promise<string> {
  const info = await getActiveTabInfo();
  return info.url;
}
