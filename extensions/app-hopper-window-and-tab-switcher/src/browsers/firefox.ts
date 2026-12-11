import { lstat, readdir, unlink } from "node:fs/promises";
import { createConnection } from "node:net";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import type { BrowserSummary } from "./types";
import type { BrowserConfig, BrowserTab, BrowserWindow } from "./types";
import { runBrowserHelper } from "../helpers/browser-helper";
import { assertNativeTabTarget } from "../helpers/browser-tab-id";
import { sortWindows } from "../helpers/window-utils";
import {
  activateRunningApplication,
  focusNativeWindowById,
  getRunningApplications,
  queryWindows,
  Window,
} from "../windows";
import { geckoConfig, type GeckoBrowserId } from "./gecko-config";
import { FIREFOX_DIRECTORY, ZEN_DIRECTORY } from "./firefox-integration";
import { reconcileFirefoxWindows, reconcileZenTabs } from "./firefox-reconciliation";
import { summarizeBrowserWindows } from "./snapshot";
import { parseBrowserProcess, sameBrowserProcess } from "./browser-process";

const ZEN_SPACE_PREFIX = "zen-space:";
const DIRECTORY = FIREFOX_DIRECTORY;
const MAX_BYTES = 1024 * 1024;

function request(
  session: string,
  command: object,
  browserId: GeckoBrowserId = "firefox",
  signal?: AbortSignal,
): Promise<unknown> {
  if (!/^[a-f0-9]{16}$/.test(session)) throw new Error("Invalid Firefox session");
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const socket = createConnection(path.join(browserId === "zen" ? ZEN_DIRECTORY : DIRECTORY, `${session}.sock`));
    const chunks: Buffer[] = [];
    let size = 0;
    let complete = false;
    function finish(error?: Error, data?: unknown) {
      if (complete) return;
      complete = true;
      signal?.removeEventListener("abort", cancel);
      socket.destroy();
      if (error) reject(error);
      else resolve(data);
    }
    const cancel = () => finish(signal!.reason);
    socket.setTimeout(5000, () => finish(new Error("Firefox bridge timed out")));
    socket.on("error", (error) => finish(error));
    socket.on("connect", () => socket.write(JSON.stringify(command) + "\n"));
    socket.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BYTES) return finish(new Error("Firefox bridge response is too large"));
      chunks.push(chunk);
      if (!chunk.includes(10)) return;
      try {
        const result = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if (result.error) finish(new Error(String(result.error)));
        else {
          const browserProcess = parseBrowserProcess(result.browserProcess);
          let data = result.data;
          if (Array.isArray(data)) data = data.map((window) => ({ ...window, browserProcess }));
          else if (data && typeof data === "object") data = { ...data, browserProcess };
          finish(undefined, data);
        }
      } catch {
        finish(new Error("Invalid Firefox bridge response"));
      }
    });
    socket.on("end", () => {
      if (!complete) finish(new Error("Firefox bridge disconnected"));
    });
    signal?.addEventListener("abort", cancel, { once: true });
    if (signal?.aborted) cancel();
  });
}

function parseBridgeWindows(value: unknown, session: string, browserId: GeckoBrowserId): BrowserWindow[] {
  if (!Array.isArray(value)) throw new Error("Invalid Firefox window list");
  return value.map((window) => {
    if (!Number.isSafeInteger(window.id) || !Array.isArray(window.tabs)) throw new Error("Invalid Firefox window");
    const browserProcess = parseBrowserProcess(window.browserProcess);
    return {
      id: `${session}:${window.id}`,
      title: typeof window.title === "string" ? window.title : "",
      ...(typeof window.activeTabUrl === "string" && window.activeTabUrl ? { activeTabUrl: window.activeTabUrl } : {}),
      ...(browserProcess ? { browserProcess } : {}),
      ...(typeof window.isLastFocused === "boolean" &&
      Number.isSafeInteger(window.focusRevision) &&
      window.focusRevision >= 0
        ? { isLastFocused: window.isLastFocused, focusRevision: window.focusRevision }
        : {}),
      tabs: window.tabs.map(
        (tab: { id: number; title: string; url: string; workspaceId?: unknown; workspace?: unknown }) => {
          if (!Number.isSafeInteger(tab.id) || typeof tab.title !== "string" || typeof tab.url !== "string") {
            throw new Error("Invalid Firefox tab");
          }
          const target = { id: `${session}:${tab.id}`, title: tab.title, url: tab.url };
          if (
            browserId === "zen" &&
            typeof tab.workspaceId === "string" &&
            tab.workspaceId.trim() &&
            typeof tab.workspace === "string" &&
            tab.workspace.trim()
          ) {
            return { ...target, workspaceId: tab.workspaceId, workspace: tab.workspace };
          }
          return target;
        },
      ),
    };
  });
}

function parseAXWindows(raw: string, spaceTabs: Map<string, BrowserTab[]>): BrowserWindow[] {
  const value: unknown = JSON.parse(raw);
  if (!Array.isArray(value)) throw new Error("Invalid Firefox window list");
  return value.map((window) => {
    if (!window || typeof window !== "object" || typeof window.id !== "string" || !Array.isArray(window.tabs)) {
      throw new Error("Invalid Firefox window");
    }
    const space =
      typeof window.space === "number" && Number.isSafeInteger(window.space) && window.space > 0
        ? window.space
        : undefined;
    if (Array.isArray(window.workspaceTabs) && window.workspaceTabs.length) {
      const named = new Map<string, BrowserTab>();
      for (const tab of window.workspaceTabs) {
        if (
          typeof tab?.id !== "string" ||
          typeof tab.title !== "string" ||
          typeof tab.url !== "string" ||
          typeof tab.workspace !== "string" ||
          !tab.workspace
        )
          throw new Error("Invalid Zen Space tab");
        named.set(tab.id, { id: ZEN_SPACE_PREFIX + tab.id, title: tab.title, url: tab.url, workspace: tab.workspace });
      }
      // Keep Essentials and other tabs outside the named sections on their regular AX focus path.
      const shared = window.tabs.filter((tab: BrowserTab) => !named.has(tab.id));
      spaceTabs.set(window.id, [...named.values(), ...shared]);
    }
    const browserProcess = parseBrowserProcess(window.browserProcess);
    return {
      id: window.id,
      title: typeof window.title === "string" ? window.title : "",
      space,
      ...(window.tabListUnavailable === true ? { tabListUnavailable: true } : {}),
      ...(typeof window.activeTabUrl === "string" && window.activeTabUrl ? { activeTabUrl: window.activeTabUrl } : {}),
      ...(browserProcess ? { browserProcess } : {}),
      ...(typeof window.isLastFocused === "boolean" ? { isLastFocused: window.isLastFocused } : {}),
      tabs: window.tabs.map((tab: { id: string; title: string; url: string }) => {
        if (!tab || typeof tab.id !== "string" || typeof tab.title !== "string" || typeof tab.url !== "string") {
          throw new Error("Invalid Firefox tab");
        }
        return { id: tab.id, title: tab.title, url: tab.url };
      }),
    };
  });
}

function filterFirefoxNativeWindows(windows: Window[], appName: string): Window[] {
  const matching = windows.filter(
    (win) =>
      win &&
      win.app === appName &&
      Number.isSafeInteger(win.id) &&
      win.id > 0 &&
      (!win.subrole || win.subrole === "AXStandardWindow"),
  );
  return sortWindows(matching);
}

async function getFirefoxNativeWindows(
  application: { appName: string; appPath?: string },
  signal?: AbortSignal,
): Promise<Window[]> {
  try {
    const allWindows = await queryWindows(signal, application);
    return filterFirefoxNativeWindows(allWindows, application.appName);
  } catch {
    signal?.throwIfAborted();
    return [];
  }
}

async function getConnectedBridgeWindows(
  browserId: GeckoBrowserId = "firefox",
  signal?: AbortSignal,
): Promise<BrowserWindow[] | null> {
  signal?.throwIfAborted();
  const files = await readdir(browserId === "zen" ? ZEN_DIRECTORY : DIRECTORY).catch(() => []);
  signal?.throwIfAborted();
  const sessions = files.filter((file) => /^[a-f0-9]{16}\.sock$/.test(file)).map((file) => file.slice(0, -5));
  if (!sessions.length) return null;
  const results = await Promise.allSettled(
    sessions.map(async (session) =>
      parseBridgeWindows(await request(session, { command: "list" }, browserId, signal), session, browserId),
    ),
  );
  signal?.throwIfAborted();
  const connected = results.filter(
    (result): result is PromiseFulfilledResult<BrowserWindow[]> => result.status === "fulfilled",
  );
  if (!connected.length) return null;
  return connected.flatMap((result) => result.value);
}

export async function isFirefoxBridgeConnected(browserId: GeckoBrowserId = "firefox"): Promise<boolean> {
  return (await getConnectedBridgeWindows(browserId)) !== null;
}

export async function getFirefoxCompanionVersions(browserId: GeckoBrowserId = "firefox"): Promise<string[]> {
  const files = await readdir(browserId === "zen" ? ZEN_DIRECTORY : DIRECTORY).catch(() => []);
  const sessions = files.filter((file) => /^[a-f0-9]{16}\.sock$/.test(file)).map((file) => file.slice(0, -5));
  const results = await Promise.allSettled(
    sessions.map((session) => request(session, { command: "status" }, browserId)),
  );
  return results.flatMap((result) => {
    if (result.status !== "fulfilled") return [];
    const value = result.value as { version?: unknown } | null;
    return typeof value?.version === "string" ? [value.version] : [];
  });
}

export async function disconnectFirefoxBridges(browserId: GeckoBrowserId = "firefox"): Promise<void> {
  const files = await readdir(browserId === "zen" ? ZEN_DIRECTORY : DIRECTORY).catch(() => []);
  const sessions = files.filter((file) => /^[a-f0-9]{16}\.sock$/.test(file)).map((file) => file.slice(0, -5));
  const results = await Promise.allSettled(
    sessions.map((session) => request(session, { command: "shutdown" }, browserId)),
  );
  for (const result of results) {
    if (result.status === "fulfilled") continue;
    const code = (result.reason as NodeJS.ErrnoException)?.code;
    if (code !== "ENOENT" && code !== "ECONNREFUSED") {
      throw new Error("Could not stop a Firefox helper. Restart Firefox and remove the local integration again.");
    }
  }
}

async function socketInfo(file: string) {
  return lstat(file).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
  });
}

export type CompanionRemovalState = "requested" | "requested-verify" | "manual";

/** Runs after unregistering the host so removal cannot start another native session. */
export async function removeCompanionSessions(browserId: GeckoBrowserId) {
  const { appName } = geckoConfig(browserId);
  const directory = browserId === "zen" ? ZEN_DIRECTORY : FIREFOX_DIRECTORY;
  const entries = await readdir(directory, { withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  const sockets = entries.filter((entry) => entry.isSocket() && /^[a-f0-9]{16}\.sock$/.test(entry.name));
  const profiles: Record<string, CompanionRemovalState> = {};
  const results = await Promise.allSettled(
    sockets.map(async ({ name }) => {
      const session = name.slice(0, -5);
      const file = path.join(directory, name);
      const original = await socketInfo(file);
      if (!original?.isSocket()) return;
      try {
        const reply = await request(session, { command: `uninstall${appName}Companion` }, browserId);
        if (reply === "requested" || reply === "requested-verify") {
          // The socket disappears on browser disconnect. A rejected uninstall leaves the helper alive.
          const deadline = Date.now() + 2500;
          while (Date.now() < deadline) {
            if (!(await socketInfo(file))) {
              profiles[session] = reply;
              return;
            }
            await delay(50);
          }
        }
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if (code === "ENOENT") return;
        if (code === "ECONNREFUSED") {
          const current = await socketInfo(file);
          if (current?.isSocket() && current.dev === original.dev && current.ino === original.ino) await unlink(file);
          return;
        }
        // Older companions and hosts reject the request. They still need their helper stopped.
      }
      // Restarting the browser can remove this socket before cleanup is retried.
      profiles[session] = "manual";
      try {
        await request(session, { command: "shutdown" }, browserId);
      } catch (error) {
        if (await socketInfo(file)) throw error;
      }
    }),
  );
  const failure = results.find((result) => result.status === "rejected");
  return {
    profiles,
    ...(failure
      ? {
          error: new Error(`Could not stop a ${appName} helper. Restart ${appName} and run cleanup again.`, {
            cause: failure.reason,
          }),
        }
      : {}),
  };
}

export async function getFirefoxWindows(
  browser?: BrowserConfig,
  preloadedNativeWindows?: Window[],
  signal?: AbortSignal,
): Promise<BrowserWindow[]> {
  signal?.throwIfAborted();
  const appName = browser?.appName ?? "Firefox";
  const browserId = appName === "Zen" ? "zen" : "firefox";
  const bridgeWindows = await getConnectedBridgeWindows(browserId, signal);
  const nativeWindows = preloadedNativeWindows
    ? filterFirefoxNativeWindows(preloadedNativeWindows, appName)
    : await getFirefoxNativeWindows({ appName, appPath: browser?.appPath }, signal);
  signal?.throwIfAborted();
  if (bridgeWindows && nativeWindows.length === 0) return bridgeWindows;
  const payload = JSON.stringify(
    nativeWindows.map((win) => ({
      id: win.id,
      pid: win.pid,
      space: win.space,
      title: win.title,
    })),
  );
  const spaceTabs = new Map<string, BrowserTab[]>();
  let axWindows: BrowserWindow[];
  try {
    const stdout = await runBrowserHelper(
      "firefox-ax",
      ["list", appName, payload, ...(browserId === "zen" ? ["zen-spaces"] : [])],
      signal,
    );
    signal?.throwIfAborted();
    axWindows = parseAXWindows(stdout, spaceTabs);
  } catch (error) {
    signal?.throwIfAborted();
    if (!bridgeWindows) throw error;
    spaceTabs.clear();
    axWindows = nativeWindows.map((window) => ({
      id: String(window.id),
      title: window.title,
      tabs: [],
      space: window.space,
      tabListUnavailable: true,
    }));
  }
  let windows = axWindows;
  if (bridgeWindows) {
    const verified = await verifyFocusIdentity(bridgeWindows, browserId, signal);
    windows = reconcileFirefoxWindows(verified, axWindows, nativeWindows.length, browserId);
  }
  if (!spaceTabs.size) return windows;
  return windows.map((window) => {
    const tabs = spaceTabs.get(window.nativeWindowId ?? window.id);
    if (!tabs || window.tabs.some((tab) => tab.workspace)) return window;
    if (!window.nativeWindowId) return { ...window, tabs, tabListUnavailable: false };
    return { ...window, ...reconcileZenTabs(window.tabs, tabs), tabListUnavailable: false };
  });
}

async function verifyFocusIdentity(windows: BrowserWindow[], browserId: GeckoBrowserId, signal?: AbortSignal) {
  const sessions = new Set(
    windows.filter((window) => window.isLastFocused && window.browserProcess).map((window) => window.id.split(":")[0]),
  );
  const verifiedIds = new Set<string>();
  await Promise.all(
    [...sessions].map(async (session) => {
      try {
        const state = (await request(session, { command: "status" }, browserId, signal)) as {
          lastFocusedWindowId?: number;
          focusRevision?: number;
          browserProcess?: BrowserWindow["browserProcess"];
        };
        const id = `${session}:${state.lastFocusedWindowId}`;
        const window = windows.find((candidate) => candidate.id === id && candidate.isLastFocused);
        if (
          window &&
          window.focusRevision !== undefined &&
          window.focusRevision === state.focusRevision &&
          sameBrowserProcess(window.browserProcess, parseBrowserProcess(state.browserProcess))
        )
          verifiedIds.add(id);
      } catch {
        signal?.throwIfAborted();
      }
    }),
  );
  return windows.map((window) => (verifiedIds.has(window.id) ? { ...window, focusVerified: true } : window));
}

export async function getFirefoxSummary(
  browser?: BrowserConfig,
  preloadedNativeWindows?: Window[],
  signal?: AbortSignal,
): Promise<BrowserSummary> {
  signal?.throwIfAborted();
  if (
    preloadedNativeWindows &&
    preloadedNativeWindows.length > 1 &&
    preloadedNativeWindows.every((win) => win["has-ax-reference"] !== false)
  ) {
    const bridgeWindows = await getConnectedBridgeWindows(browser?.appName === "Zen" ? "zen" : "firefox", signal);
    if (!bridgeWindows) return { windows: preloadedNativeWindows.length, tabs: undefined };
  }

  const windows = await getFirefoxWindows(browser, preloadedNativeWindows, signal);
  return summarizeBrowserWindows(windows);
}

export async function focusFirefoxTab(
  windowId: string,
  tabId: string,
  browser?: BrowserConfig,
  expectedTitle = "",
  nativeWindowId?: string,
): Promise<void> {
  const appName = browser?.appName ?? "Firefox";
  if (appName === "Zen" && tabId.startsWith(ZEN_SPACE_PREFIX)) {
    const nativeId = nativeWindowId ?? windowId;
    const target = tabId.slice(ZEN_SPACE_PREFIX.length);
    assertNativeTabTarget(nativeId, target, appName);
    await runBrowserHelper("firefox-ax", ["focus", appName, nativeId, target, expectedTitle, "zen-spaces"]);
    return;
  }
  if (appName === "Zen" && nativeWindowId && tabId.startsWith(nativeWindowId + ":ax:")) {
    assertNativeTabTarget(nativeWindowId, tabId, appName);
    await runBrowserHelper("firefox-ax", ["focus", appName, nativeWindowId, tabId, expectedTitle]);
    return;
  }
  const sessionWindow = /^([a-f0-9]{16}):(\d+)$/.exec(windowId);
  if (sessionWindow) {
    const sessionTab = /^([a-f0-9]{16}):(\d+)$/.exec(tabId);
    if (!sessionTab || sessionWindow[1] !== sessionTab[1]) {
      throw new Error("Firefox tab session changed. Refresh the list.");
    }
    await request(
      sessionWindow[1],
      {
        command: "focus",
        windowId: Number(sessionWindow[2]),
        tabId: Number(sessionTab[2]),
      },
      appName === "Zen" ? "zen" : "firefox",
    );
    // Validate only the known window's live owner before raising it.
    if (nativeWindowId) {
      await focusNativeWindowById(Number(nativeWindowId), undefined, { appName, appPath: browser?.appPath });
    } else {
      // The companion already chose the exact window. Ambiguous AX titles must
      // not make that selection fail or cause us to raise a different window.
      const apps = (await getRunningApplications()).filter((app) =>
        browser?.appPath ? app.bundlePath === browser.appPath : app.localizedName === appName,
      );
      if (apps.length !== 1) throw new Error(`Could not identify the ${appName} process. Refresh the list.`);
      await activateRunningApplication(apps[0].pid);
    }
    return;
  }

  assertNativeTabTarget(windowId, tabId, appName);
  await runBrowserHelper("firefox-ax", ["focus", appName, windowId, tabId, expectedTitle]);
}
