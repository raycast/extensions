import { readdir } from "node:fs/promises";
import { bridgeRequest } from "./bridge-request";
import { type BrowserProcessIdentity, parseBrowserProcess, sameBrowserProcess } from "./browser-process";
import { isCompanionVersion } from "./companion-release";
import { SEARCH_DIRECTORY } from "./search-integration";
import { searchSessionVersion, searchViewSnapshot } from "./search-session";
import type { BrowserConfig, BrowserTab, BrowserWindow } from "./types";
import { runBrowserHelper } from "../helpers/browser-helper";
import { focusNativeWindowById, type Window } from "../windows";

const prefix = "search-bridge:";
const expired = "Search tab list expired. Refresh the list.";
// Search can throttle its extension on another macOS desktop. This request
// runs alongside the native scan and returns as soon as the port responds.
const listTimeout = 1000;

interface SearchBridgeWindow {
  browserProcess: BrowserProcessIdentity;
  tabs: BrowserTab[];
}

async function sessions() {
  const files = await readdir(SEARCH_DIRECTORY).catch(() => []);
  return files.filter((name) => /^[a-f0-9]{16}\.sock$/.test(name)).map((name) => name.slice(0, -5));
}

function parseTabs(value: unknown, session: string, pid: number): SearchBridgeWindow[] {
  if (!Array.isArray(value) || !value.length) return [];
  const owner = parseBrowserProcess(value[0]?.browserProcess);
  if (owner?.pid !== pid) return [];
  const windows = new Map<number, Map<number, BrowserTab>>();
  const ids = new Set<number>();
  for (const tab of value) {
    if (
      !tab ||
      !sameBrowserProcess(owner, parseBrowserProcess(tab.browserProcess)) ||
      !Number.isSafeInteger(tab.id) ||
      tab.id < 0 ||
      ids.has(tab.id) ||
      !Number.isSafeInteger(tab.windowId) ||
      tab.windowId < 0 ||
      !Number.isSafeInteger(tab.index) ||
      tab.index < 0 ||
      typeof tab.title !== "string" ||
      typeof tab.url !== "string" ||
      tab.incognito
    )
      return [];
    ids.add(tab.id);
    const row = windows.get(tab.windowId) ?? new Map<number, BrowserTab>();
    if (row.has(tab.index)) return [];
    row.set(tab.index, { id: [prefix + session, tab.windowId, tab.id].join(":"), title: tab.title, url: tab.url });
    windows.set(tab.windowId, row);
  }
  return [...windows.values()].map((row) => ({
    browserProcess: owner,
    tabs: [...row].sort(([a], [b]) => a - b).map(([, tab]) => tab),
  }));
}

export async function readSearchBridge(pid: number, signal?: AbortSignal): Promise<SearchBridgeWindow[]> {
  const candidates = await sessions();
  const results = await Promise.all(
    candidates.map(async (session) => {
      try {
        const data = await bridgeRequest(SEARCH_DIRECTORY, "Search", session, { command: "list" }, signal, listTimeout);
        return parseTabs(data, session, pid);
      } catch {
        return [];
      }
    }),
  );
  const live = results.filter((rows) => rows.length);
  return live.length === 1 ? live[0] : [];
}

export async function getSearchCompanionVersions() {
  const results = await Promise.all(
    (await sessions()).map(async (session) => {
      const reply = await bridgeRequest(
        SEARCH_DIRECTORY,
        "Search",
        session,
        { command: "status" },
        undefined,
        500,
      ).catch(() => null);
      if (reply && typeof reply === "object" && "version" in reply && isCompanionVersion(reply.version))
        return reply.version;
    }),
  );
  return [...new Set(results.filter((version) => version !== undefined))];
}

export async function disconnectSearch() {
  await Promise.all(
    (await sessions()).map(async (session) => {
      try {
        await bridgeRequest(SEARCH_DIRECTORY, "Search", session, { command: "shutdown" });
      } catch (error) {
        if (!["ENOENT", "ECONNREFUSED"].includes((error as NodeJS.ErrnoException).code ?? "")) throw error;
      }
    }),
  );
}

// A WebExtension window ID is unrelated to a macOS window number. Match the
// entire current row in both directions and leave every parked handle intact.
export function attachSearchBridge(
  windows: BrowserWindow[],
  native: Window[],
  rows: SearchBridgeWindow[],
  counts: Map<string, number>,
) {
  if (!rows.length) return windows;
  const keys = (tabs: BrowserTab[]) => JSON.stringify(tabs.map((tab) => tab.url));
  const signatures = windows.map((win) => {
    const count = counts.get(win.id);
    if (!count || count > win.tabs.length) return;
    return keys(win.tabs.slice(0, count));
  });
  const candidates = rows.map(({ tabs }) => keys(tabs));
  return windows.map((win, index) => {
    if (!native.some((n) => String(n.id) === win.id && n.pid === rows[0].browserProcess.pid)) return win;
    if (win.windowOnlyPID && !win.noPublicTabs && windows.length === 1 && rows.length === 1) {
      return { id: win.id, title: win.title, ...rows[0] };
    }
    const key = signatures[index];
    if (!key || signatures.indexOf(key) !== signatures.lastIndexOf(key)) return win;
    const match = candidates.indexOf(key);
    if (match < 0 || match !== candidates.lastIndexOf(key)) return win;
    const { tabs: row, browserProcess } = rows[match];
    const seen = new Set<string>();
    const repeated = new Set<string>();
    for (const tab of row) {
      if (seen.has(tab.url)) repeated.add(tab.url);
      seen.add(tab.url);
    }
    const tabs = win.tabs.map((tab, i) => {
      const current = row[i];
      if (!current) return tab;
      // Only copy a saved alias when there is a unique URL. Duplicates use the
      // companion's own title and ID together, never a guessed tab position.
      const title = repeated.has(current.url) ? current.title : tab.title;
      return { ...tab, title, id: current.id };
    });
    return { ...win, tabs, browserProcess };
  });
}

export function isSearchBridgeTab(id: string) {
  return id.startsWith(prefix);
}

function bridgeTarget(id: string) {
  const match = /^search-bridge:([a-f0-9]{16}):(\d+):(\d+)$/.exec(id);
  if (!match) throw new Error(expired);
  return { session: match[1], windowId: Number(match[2]), tabId: Number(match[3]) };
}

function matchesSpaceTab(tabs: BrowserTab[], index: number, expected: BrowserTab) {
  const matches = tabs.filter((item) => item.url === expected.url);
  if (matches.length === 1) return matches[0] === tabs[index];
  // Search can expose the same URL twice. Only a unique, unchanged title
  // can distinguish those pages if they moved between the two reads.
  const titled = matches.filter((item) => item.title === expected.title);
  return titled.length === 1 && titled[0] === tabs[index];
}

async function prepareSpace(window: BrowserWindow, tab: BrowserTab, args: string[]) {
  const current = window.tabs.find((item) => isSearchBridgeTab(item.id));
  const owner = window.browserProcess;
  if (!current || !owner) throw new Error(expired);
  const previous = bridgeTarget(current.id);
  const version = searchSessionVersion();
  const reply = await runBrowserHelper("search-browser", [...args, "prepare-bridge"]);
  if (reply === "ok") return; // Native selection already completed.
  const { index, urls } = JSON.parse(reply) as { index: number; urls: unknown };
  if (!Number.isSafeInteger(index) || !Array.isArray(urls) || urls[index] !== tab.url) throw new Error(expired);

  // Space changes replace the IDs exposed by WebKit. Resolve against the
  // same port, process and window, using the live order verified by Swift.
  const data = await bridgeRequest(
    SEARCH_DIRECTORY,
    "Search",
    previous.session,
    { command: "list" },
    undefined,
    listTimeout,
  ).catch(() => {
    throw new Error(expired);
  });
  const row = parseTabs(data, previous.session, owner.pid).find(
    (candidate) => bridgeTarget(candidate.tabs[0].id).windowId === previous.windowId,
  );
  if (
    version !== searchSessionVersion() ||
    !row ||
    !sameBrowserProcess(row.browserProcess, owner) ||
    row.tabs.length !== urls.length ||
    !row.tabs.every((item, i) => item.url === urls[i]) ||
    !matchesSpaceTab(row.tabs, index, tab)
  ) {
    throw new Error(expired);
  }
  return bridgeTarget(row.tabs[index].id);
}

export async function focusSearchTab(
  browser: BrowserConfig,
  windowId: string,
  id: string,
  title: string,
  expectedUrl?: string,
) {
  const window = searchViewSnapshot()?.find((win) => win.id === windowId);
  const tab = window?.tabs.find((item) => item.id === id);
  const pid = window?.browserProcess?.pid;
  const direct = isSearchBridgeTab(id);
  const args = ["focus", browser.appName, windowId, id, title];
  if (!direct && !pid) {
    await runBrowserHelper("search-browser", args);
    return;
  }
  if (!window || !tab || !pid || (expectedUrl !== undefined && tab.url !== expectedUrl)) throw new Error(expired);
  const target = direct ? bridgeTarget(id) : await prepareSpace(window, tab, args);
  if (!target) return;
  const result = await bridgeRequest(
    SEARCH_DIRECTORY,
    "Search",
    target.session,
    {
      command: "focus",
      windowId: target.windowId,
      tabId: target.tabId,
      url: tab.url,
    },
    undefined,
    2000,
  ).catch(() => {
    throw new Error("Search could not switch tabs. Refresh the list.");
  });
  if (result !== true) throw new Error(expired);
  // A focused WebExtension window can still be on another macOS desktop.
  // Raise and verify its native counterpart before Raycast closes.
  await focusNativeWindowById(Number(windowId), pid, browser);
}
