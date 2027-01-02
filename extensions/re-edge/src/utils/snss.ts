import { existsSync, readdirSync, readFileSync, statSync } from "fs";
import path from "path";
import { DEFAULT_PROFILE_ID } from "../constants";
import { ClosedTabEntry } from "../types/interfaces";
import { getLocalStatePath, getSessionsDir } from "./pathUtils";

export interface SessionTab {
  index: number;
  title: string;
  url: string;
  selected: boolean;
}

export interface SessionWindow {
  windowId: number;
  profile: string;
  selectedTabIndex: number;
  tabs: SessionTab[];
}

interface InternalTab {
  id: number;
  windowId: number;
  index: number;
  navIndex: number;
  navs: Map<number, { url: string; title: string }>;
  closed: boolean;
}

interface InternalWindow {
  id: number;
  selectedTabIndex: number;
  closed: boolean;
}

function align4(n: number): number {
  return (n + 3) & ~3;
}

function tryReadBuffer(filePath: string): Buffer | null {
  try {
    return readFileSync(filePath);
  } catch {
    // Active Session_* / Tabs_* files are locked exclusively by Edge while running on Windows
    return null;
  }
}

function readNavigationPickle(p: Buffer): { tabId: number; navIdx: number; url: string; title: string } | null {
  if (p.length < 16) return null;
  try {
    let o = 4; // skip 4-byte pickle payload size
    const tabId = p.readInt32LE(o);
    o += 4;
    const navIdx = p.readInt32LE(o);
    o += 4;
    if (o + 4 > p.length) return null;
    const urlLen = p.readUInt32LE(o);
    o += 4;
    if (o + urlLen > p.length) return null;
    const url = p.subarray(o, o + urlLen).toString("utf8");
    o += align4(urlLen);
    if (o + 4 > p.length) return null;
    const titleLen = p.readUInt32LE(o); // UTF-16LE code units
    o += 4;
    const titleBytes = titleLen * 2;
    if (o + titleBytes > p.length) return null;
    const title = p.subarray(o, o + titleBytes).toString("utf16le");
    return { tabId, navIdx, url, title };
  } catch {
    return null;
  }
}

function parseSessionBuffer(buf: Buffer, profile: string): SessionWindow[] {
  if (buf.length < 8 || buf.subarray(0, 4).toString("ascii") !== "SNSS") {
    return [];
  }

  const tabs = new Map<number, InternalTab>();
  const windows = new Map<number, InternalWindow>();

  const getTab = (id: number): InternalTab => {
    let t = tabs.get(id);
    if (!t) {
      t = { id, windowId: -1, index: 0, navIndex: -1, navs: new Map(), closed: false };
      tabs.set(id, t);
    }
    return t;
  };

  const getWindow = (id: number): InternalWindow => {
    let w = windows.get(id);
    if (!w) {
      w = { id, selectedTabIndex: -1, closed: false };
      windows.set(id, w);
    }
    return w;
  };

  let off = 8;
  while (off + 3 <= buf.length) {
    const size = buf.readUInt16LE(off);
    off += 2;
    if (size === 0 || off + size > buf.length) break;

    const cmd = buf[off];
    const p = buf.subarray(off + 1, off + size);
    off += size;

    if (cmd === 0 && p.length >= 8) {
      const winId = p.readInt32LE(0);
      const tabId = p.readInt32LE(4);
      const t = getTab(tabId);
      t.windowId = winId;
      t.closed = false;
      const w = getWindow(winId);
      w.closed = false;
    } else if (cmd === 2 && p.length >= 8) {
      const tabId = p.readInt32LE(0);
      const idx = p.readInt32LE(4);
      getTab(tabId).index = idx;
    } else if (cmd === 6) {
      const nav = readNavigationPickle(p);
      if (nav) {
        const t = getTab(nav.tabId);
        t.navs.set(nav.navIdx, { url: nav.url, title: nav.title });
        if (t.navIndex < 0) t.navIndex = nav.navIdx;
      }
    } else if (cmd === 7 && p.length >= 8) {
      const tabId = p.readInt32LE(0);
      const navIdx = p.readInt32LE(4);
      getTab(tabId).navIndex = navIdx;
    } else if (cmd === 8 && p.length >= 8) {
      const winId = p.readInt32LE(0);
      const idx = p.readInt32LE(4);
      if (idx >= 0) {
        getWindow(winId).selectedTabIndex = idx;
      }
    } else if (cmd === 15 && p.length >= 4) {
      const tabId = p.readInt32LE(0);
      getTab(tabId).closed = true;
    } else if (cmd === 16 && p.length >= 4) {
      const winId = p.readInt32LE(0);
      getWindow(winId).closed = true;
    }
  }

  const result: SessionWindow[] = [];
  for (const w of windows.values()) {
    if (w.closed) continue;
    const wTabs = [...tabs.values()]
      .filter((t) => !t.closed && t.windowId === w.id)
      .sort((a, b) => a.index - b.index)
      .map((t, pos) => {
        const nav = t.navs.get(t.navIndex) ?? [...t.navs.values()].pop();
        return {
          index: pos,
          title: nav?.title ?? "",
          url: nav?.url ?? "",
          selected: pos === w.selectedTabIndex || t.index === w.selectedTabIndex,
        };
      })
      .filter((t) => t.title.length > 0 || t.url.length > 0);

    if (wTabs.length > 0) {
      result.push({
        windowId: w.id,
        profile,
        selectedTabIndex: w.selectedTabIndex,
        tabs: wTabs,
      });
    }
  }

  return result;
}

function chromeTimeToDate(microsecondsSince1601: bigint): Date | undefined {
  if (microsecondsSince1601 <= 0n) return undefined;
  const epochDiffMs = 11644473600000n;
  const unixMs = microsecondsSince1601 / 1000n - epochDiffMs;
  const msNum = Number(unixMs);
  if (!Number.isFinite(msNum) || msNum < 946684800000 || msNum > 4102444800000) return undefined;
  return new Date(msNum);
}

function parseTabsBuffer(buf: Buffer, profile: string): ClosedTabEntry[] {
  if (buf.length < 8 || buf.subarray(0, 4).toString("ascii") !== "SNSS") {
    return [];
  }

  interface ClosedRecord {
    id: number;
    navIndex: number;
    navs: Map<number, { url: string; title: string }>;
    restored: boolean;
    order: number;
    closedAt?: Date;
  }

  const records = new Map<number, ClosedRecord>();
  let seq = 0;

  const getRec = (id: number): ClosedRecord => {
    let r = records.get(id);
    if (!r) {
      r = { id, navIndex: -1, navs: new Map(), restored: false, order: ++seq };
      records.set(id, r);
    }
    return r;
  };

  let off = 8;
  while (off + 3 <= buf.length) {
    const size = buf.readUInt16LE(off);
    off += 2;
    if (size === 0 || off + size > buf.length) break;

    const cmd = buf[off];
    const p = buf.subarray(off + 1, off + size);
    off += size;

    if (cmd === 1) {
      // kCommandUpdateTabNavigation
      const nav = readNavigationPickle(p);
      if (nav) {
        const r = getRec(nav.tabId);
        r.navs.set(nav.navIdx, { url: nav.url, title: nav.title });
        r.order = ++seq;
        if (r.navIndex < 0) r.navIndex = nav.navIdx;
      }
    } else if (cmd === 2 && p.length >= 4) {
      // kCommandRestoredEntry
      const tabId = p.readInt32LE(0);
      getRec(tabId).restored = true;
    } else if (cmd === 4 && p.length >= 8) {
      // kCommandSelectedNavigationInTab (id: int32, index: int32, optional timestamp: int64)
      const tabId = p.readInt32LE(0);
      const navIdx = p.readInt32LE(4);
      const r = getRec(tabId);
      r.navIndex = navIdx;
      r.order = ++seq;
      if (p.length >= 16) {
        try {
          const ts = p.readBigInt64LE(8);
          const dt = chromeTimeToDate(ts);
          if (dt) r.closedAt = dt;
        } catch {
          // Ignore malformed timestamp
        }
      }
    }
  }

  const seenUrls = new Set<string>();
  const items: ClosedTabEntry[] = [];

  const sorted = [...records.values()]
    .filter((r) => !r.restored)
    .sort((a, b) => {
      const ta = a.closedAt?.getTime() ?? 0;
      const tb = b.closedAt?.getTime() ?? 0;
      if (ta !== tb) return tb - ta;
      return b.order - a.order;
    });

  for (const r of sorted) {
    const nav = r.navs.get(r.navIndex) ?? [...r.navs.values()].pop();
    if (!nav?.url) continue;
    if (/^(edge|chrome):\/\/newtab\/?$/i.test(nav.url) || nav.url === "about:blank") continue;
    if (seenUrls.has(nav.url)) continue;
    seenUrls.add(nav.url);

    items.push({
      id: `${profile}-${r.id}`,
      url: nav.url,
      title: nav.title || nav.url,
      closedAt: r.closedAt,
      profile,
    });
  }

  return items;
}

export function listEdgeProfileIds(): string[] {
  const localState = getLocalStatePath();
  if (!existsSync(localState)) return [DEFAULT_PROFILE_ID];

  try {
    const parsed = JSON.parse(readFileSync(localState, "utf8"));
    const infoCache = parsed?.profile?.info_cache;
    if (infoCache && typeof infoCache === "object") {
      const keys = Object.keys(infoCache);
      if (keys.length > 0) return keys;
    }
  } catch {
    // Fall back to Default
  }
  return [DEFAULT_PROFILE_ID];
}

function getSortedSessionFiles(sessionsDir: string, prefix: "Session_" | "Tabs_"): string[] {
  if (!existsSync(sessionsDir)) return [];
  try {
    return readdirSync(sessionsDir)
      .filter((name) => name.startsWith(prefix))
      .map((name) => {
        const full = path.join(sessionsDir, name);
        try {
          return { full, mtimeMs: statSync(full).mtimeMs };
        } catch {
          return { full, mtimeMs: 0 };
        }
      })
      .sort((a, b) => b.mtimeMs - a.mtimeMs)
      .map((f) => f.full);
  } catch {
    return [];
  }
}

/**
 * Reads the most recent readable Edge SNSS Session_* file per profile.
 * Falls back to the previous session file if the active one is locked by Edge.
 */
export function readEdgeSessionWindows(): SessionWindow[] {
  const allWindows: SessionWindow[] = [];

  for (const profile of listEdgeProfileIds()) {
    const files = getSortedSessionFiles(getSessionsDir(profile), "Session_");
    for (const file of files) {
      const buf = tryReadBuffer(file);
      if (!buf) continue;
      const parsed = parseSessionBuffer(buf, profile);
      if (parsed.length > 0) {
        allWindows.push(...parsed);
        break;
      }
    }
  }

  return allWindows;
}

/**
 * Reads recently closed tabs from Edge's SNSS Tabs_* files for a profile.
 */
export function readRecentlyClosedTabs(profile?: string): ClosedTabEntry[] {
  const targetProfile = profile ?? DEFAULT_PROFILE_ID;
  const files = getSortedSessionFiles(getSessionsDir(targetProfile), "Tabs_");
  const seenUrls = new Set<string>();
  const combined: ClosedTabEntry[] = [];

  for (const file of files) {
    const buf = tryReadBuffer(file);
    if (!buf) continue;
    for (const item of parseTabsBuffer(buf, targetProfile)) {
      if (seenUrls.has(item.url)) continue;
      seenUrls.add(item.url);
      combined.push(item);
    }
  }

  return combined;
}
