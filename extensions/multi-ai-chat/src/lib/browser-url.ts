interface BrowserTab {
  id: number;
  url: string;
  active: boolean;
}

export interface BrowserTabsApi {
  getTabs(): Promise<BrowserTab[]>;
  getContent(options: {
    cssSelector: string;
    format: "text";
    tabId?: number;
  }): Promise<string>;
}

export async function readBrowserUrl(): Promise<string> {
  const { BrowserExtension, environment, getFrontmostApplication } =
    await import("@raycast/api");
  // The source tab can be in a different browser from the prompt's destination.
  if ((await getFrontmostApplication()).bundleId === "com.ardia.browser") {
    const { runAppleScript } = await import("@raycast/utils");
    const url = await runAppleScript(`
      tell application id "com.ardia.browser"
        if (count of windows) is 0 then return ""
        if incognito of front window then return ""
        return URL of active tab of front window
      end tell
    `);
    if (!/^https?:\/\//i.test(url)) {
      throw new Error(
        "Focus a web page in a regular Ardia window for {browser-url}",
      );
    }
    return url;
  }
  if (!environment.canAccess(BrowserExtension)) {
    throw new Error(
      "Install the Raycast browser extension to use {browser-url}",
    );
  }
  return getFocusedTabUrl(BrowserExtension);
}

export async function getFocusedTabUrl(
  browser: BrowserTabsApi,
): Promise<string> {
  const activeTabs = (await browser.getTabs()).filter((tab) => tab.active);
  if (activeTabs.length === 0) {
    throw new Error("No open browser tab found for {browser-url}");
  }
  if (activeTabs.length === 1) return activeTabs[0].url;

  // getTabs() marks one active tab per window without saying which window is
  // focused, but getContent() without a tabId reads the focused window's tab.
  // Match it against each candidate's live document title, and fail instead
  // of guessing unless every read succeeds, exactly one candidate matches,
  // and neither the focused title nor the active tabs changed meanwhile.
  const readTitle = (tabId?: number) =>
    browser
      .getContent({ cssSelector: "head > title", format: "text", tabId })
      .then(normalizeTitle);
  try {
    const focusedTitle = await readTitle();
    const titles = await Promise.all(
      activeTabs.map((tab) => readTitle(tab.id)),
    );
    const matches = activeTabs.filter((_, i) => titles[i] === focusedTitle);
    if (
      focusedTitle &&
      matches.length === 1 &&
      (await readTitle()) === focusedTitle &&
      activeTabsKey(await browser.getTabs()) === activeTabsKey(activeTabs)
    ) {
      return matches[0].url;
    }
  } catch {
    // An unreadable tab leaves the focused tab unverified.
  }
  throw new Error(
    "Couldn't identify the focused browser tab for {browser-url}. Close other browser windows and try again.",
  );
}

function activeTabsKey(tabs: BrowserTab[]): string {
  return JSON.stringify(
    tabs
      .filter((tab) => tab.active)
      .map((tab) => [tab.id, tab.url])
      .sort(),
  );
}

function normalizeTitle(title: string): string {
  return title.replaceAll(/\s+/g, " ").trim();
}
