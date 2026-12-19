import { runAppleScript } from "@raycast/utils";
import { setTimeout } from "timers/promises";
import { findTab, toAutomationError } from "../find-tab";
import { isWindows } from "../platform";
import { runWindowsAutomation } from "../windows-automation";

const DEFAULT_MAX_LENGTH = 20000;
const MAX_LENGTH_CAP = 50000;
const LOADING_TIMEOUT_MS = 5000;
const LOADING_POLL_MS = 250;

const JAVASCRIPT_FLAG_ERROR =
  "Reading page contents requires Dia to allow JavaScript from AppleScript. Quit Dia, then reopen it from Terminal with: open -a Dia --args --enable-applescript-javascript";

// Declared inline rather than extending TabTarget: Raycast's tool schema extraction drops inherited properties
type Input = {
  /**
   * The ID of the tab, when known from a previous tool result.
   */
  tabId?: string;

  /**
   * Text matched against tab titles and URLs (case-insensitive), e.g. "github" or "Hacker News".
   *
   * @remarks
   * Ignored when tabId is provided. Omit both tabId and query to target the focused tab.
   */
  query?: string;

  /**
   * The maximum number of characters of page text to return.
   *
   * @default 20000
   * @remarks
   * Capped at 50000. Longer pages are truncated.
   */
  maxLength?: number;
};

type PageText = { title: string; url: string; readyState: string; length: number; isBlank: boolean; text: string };

/**
 * Returns the visible text of a Dia tab, or of the focused tab when no tab is specified.
 * Use it to read, summarize or answer questions about a page.
 */
export default async function tool(input: Input) {
  const maxLength = Math.min(Math.max(Math.floor(input.maxLength ?? DEFAULT_MAX_LENGTH), 1), MAX_LENGTH_CAP);
  const tab = await findTab(input);
  if (isWindows)
    return runWindowsAutomation("read-tab", { tabId: tab.tabId, windowId: tab.windowId, space: tab.space, maxLength });
  // A window's tabs only hold the space it shows, so a tab in another space is reached through its profile
  const tabArgs = [tab.tabId, tab.windowId, tab.space && !tab.isActiveSpace ? tab.space : ""];

  const stillLoading = await waitUntilLoaded(tabArgs).catch((error) => {
    throw toReadError(error, tab.title);
  });

  // Read title and URL with the text, since the tab may have navigated since findTab.
  // Check for blank text before truncating, so a short excerpt of a readable page isn't mistaken for an empty page.
  // Truncate inside the page so huge documents never cross the AppleScript bridge.
  // Return the object itself: Dia serializes the script's result to JSON.
  const javascript = `(() => {
    const text = document.body ? document.body.innerText : "";
    return {
      title: document.title,
      url: location.href,
      readyState: document.readyState,
      length: text.length,
      isBlank: text.trim().length === 0,
      text: text.slice(0, ${maxLength}),
    };
  })()`;

  let result: string;
  try {
    result = await runAppleScript(tabScript("execute _tab javascript (item 4 of argv)"), [...tabArgs, javascript]);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes("enable-applescript-javascript") || message.includes("-10006")) {
      throw new Error(JAVASCRIPT_FLAG_ERROR);
    }
    if (message.includes("-1743") || message.includes("-1728")) {
      throw toReadError(error, tab.title);
    }
    // Internal pages return "missing value" and are handled below; anything else here is an unexpected failure
    throw new Error(`Couldn't read this tab ("${tab.title}"): ${message.trim()}`);
  }

  // Dia returns "missing value" instead of running scripts on its own pages, such as a new tab
  if (result.trim() === "missing value") {
    throw new Error(
      `"${tab.title}" is a Dia internal page, such as a new tab or settings. Dia internal pages cannot be read.`,
    );
  }

  let page: PageText;
  try {
    const parsed = JSON.parse(result);
    // Tolerate a result serialized twice, in case a Dia version returns the JSON as a string
    page = typeof parsed === "string" ? JSON.parse(parsed) : parsed;
  } catch {
    throw new Error(`Couldn't read "${tab.title}": the page returned no text. JavaScript may be blocked on this page.`);
  }
  if (!page || typeof page.text !== "string") {
    throw new Error(`Couldn't read "${tab.title}": the page returned no text. JavaScript may be blocked on this page.`);
  }

  if (page.isBlank) {
    if (stillLoading || page.readyState === "loading") {
      throw new Error(`"${page.title || tab.title}" is still loading. Try again in a moment.`);
    }
    throw new Error(
      `"${page.title || page.url}" has loaded, but the page has no readable text (it may contain only images or media). Its contents can't be summarized.`,
    );
  }

  return {
    tabId: tab.tabId,
    title: page.title,
    url: page.url,
    loading: stillLoading || page.readyState === "loading",
    truncated: page.length > page.text.length,
    text: page.text,
  };
}

/** Turns AppleScript failures into messages that say what to do: grant Automation access, or the tab is gone. */
function toReadError(error: unknown, title: string): unknown {
  if (error instanceof Error && error.message.includes("-1728")) {
    return new Error(`"${title}" is no longer open.`);
  }
  return toAutomationError(error);
}

/**
 * AppleScript that runs `body` with `_tab` set to the tab. Run it with `[tabId, windowId, space]`, where `space` is
 * empty for a tab in the space its window shows. Extra arguments follow as `item 4 of argv` and on.
 */
function tabScript(body: string) {
  return `
    on run argv
      set _tabId to item 1 of argv
      set _windowId to item 2 of argv
      set _space to item 3 of argv
      tell application "Dia"
        if _space is "" then
          set _tab to tab id _tabId of window id _windowId
        else
          set _tab to tab id _tabId of profile _space of window id _windowId
        end if
        ${body}
      end tell
    end run
  `;
}

/** Waits for the tab to finish loading, up to a timeout. Returns whether it is still loading. */
async function waitUntilLoaded(tabArgs: string[]): Promise<boolean> {
  const deadline = Date.now() + LOADING_TIMEOUT_MS;
  for (;;) {
    const loading = (await runAppleScript(tabScript("return loading of _tab"), tabArgs)).trim();
    if (loading !== "true") return false;
    if (Date.now() >= deadline) return true;
    await setTimeout(LOADING_POLL_MS);
  }
}
