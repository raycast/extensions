// @ts-check
/// <reference types="firefox-webext-browser" />
(() => {
  /** @type {typeof browser} */
  const chrome = Reflect.get(globalThis, "chrome");
  /** @typedef {{requestId: string, command: string, windowId?: number, tabId?: number, url?: string}} Request */
  /** @param {browser.tabs.Tab} tab */
  function publicURL(tab) {
    const raw = tab.url ?? "";
    if (!raw.includes("@")) return raw;
    try {
      const url = new URL(raw);
      if (!url.username && !url.password) return raw;
      url.username = url.password = "";
      return url.href;
    } catch {
      return "";
    }
  }

  /** @param {Request} request */
  async function handle(request) {
    if (request.command === "status") return { version: chrome.runtime.getManifest().version };
    if (request.command === "list") {
      const tabs = await chrome.tabs.query({});
      return tabs
        .filter((tab) => !tab.incognito && tab.id != null)
        .map((tab) => ({
          id: tab.id,
          windowId: tab.windowId,
          index: tab.index,
          title: tab.title ?? "",
          url: publicURL(tab),
        }));
    }
    const { windowId, tabId } = request;
    if (request.command !== "focus" || windowId == null || tabId == null) throw new Error("Invalid command");
    const tab = await chrome.tabs.get(tabId);
    if (tab.incognito || tab.windowId !== windowId || publicURL(tab) !== request.url) {
      throw new Error("Search tab changed. Refresh the list.");
    }
    await chrome.tabs.update(tabId, { active: true });
    await chrome.windows.update(windowId, { focused: true });
    const selected = await chrome.tabs.get(tabId);
    if (!selected.active || selected.incognito || selected.windowId !== windowId) {
      throw new Error("Search could not select this tab.");
    }
    return true;
  }

  /** @type {browser.runtime.Port | undefined} */
  let port;
  let delay = 1000;
  function retry() {
    port = undefined;
    setTimeout(connect, delay);
    delay = Math.min(30000, delay * 2);
  }
  function connect() {
    if (port) return;
    try {
      const current = chrome.runtime.connectNative("app_hopper.search");
      port = current;
      current.onDisconnect.addListener(() => {
        void chrome.runtime.lastError;
        if (port === current) retry();
      });
      current.onMessage.addListener(async (message) => {
        const request = /** @type {Request} */ (message);
        const { requestId } = request;
        delay = 1000;
        let reply;
        try {
          reply = { requestId, data: await handle(request) };
        } catch (error) {
          reply = { requestId, error: error instanceof Error ? error.message : "Search request failed" };
        }
        if (port === current) current.postMessage(reply);
      });
    } catch {
      retry();
    }
  }
  chrome.runtime.onStartup.addListener(connect);
  chrome.runtime.onInstalled.addListener(connect);
  connect();
})();
