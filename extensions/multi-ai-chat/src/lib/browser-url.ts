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
