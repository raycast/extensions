import { Clipboard } from "@raycast/api";
import { execFile } from "child_process";
import { promisify } from "util";
import { runChromeScript } from "./applescript";
import { getBrowserName } from "./browser";
import { clickChromeMenuItem, MenuItemMatcher } from "./menu";
import { setActiveTabUrl } from "./tabs";

const execFileAsync = promisify(execFile);

export async function clickMenuItemOrThrow(label: string, matcher: MenuItemMatcher) {
  const browser = getBrowserName();
  const result = await clickChromeMenuItem(matcher);
  if (result === "not running") {
    throw new Error(`${browser} is not running`);
  }
  if (result === "disabled") {
    throw new Error(`"${label}" is not available for the current tab`);
  }
  if (result !== "clicked") {
    throw new Error(`Could not find "${label}" in ${browser}'s menu`);
  }
}

async function getActiveTab(): Promise<{ title: string; url: string }> {
  const browser = getBrowserName();
  const output = await runChromeScript(`
    if application "${browser}" is not running then return "__NOT_RUNNING__"
    tell application "${browser}"
      try
        set currentTab to active tab of front window
        return (title of currentTab) & linefeed & (URL of currentTab)
      on error
        return ""
      end try
    end tell
  `);

  if (output.trim() === "__NOT_RUNNING__") {
    throw new Error(`${browser} is not running`);
  }

  const separator = output.lastIndexOf("\n");
  const url = output.slice(separator + 1).trim();
  if (separator === -1 || !url) {
    throw new Error("No active tab found");
  }
  return { title: output.slice(0, separator).trim(), url };
}

export async function addTabToSplitView() {
  await clickMenuItemOrThrow("Add Tab to New Split View", {
    menu: "Tab",
    keyEquivalent: { char: "N", modifiers: 2 },
  });
}

export async function copyTabUrl() {
  const { url } = await getActiveTab();
  await Clipboard.copy(url);
  return "Copied tab URL to clipboard";
}

export function formatMarkdownLink(title: string, url: string): string {
  const escapedTitle = (title || url).replace(/([\\[\]])/g, "\\$1");
  return `[${escapedTitle}](${url})`;
}

export async function copyTabUrlAsMarkdown() {
  const { title, url } = await getActiveTab();
  await Clipboard.copy(formatMarkdownLink(title, url));
  return "Copied tab URL as Markdown";
}

export async function pinOrUnpinTab() {
  await clickMenuItemOrThrow("Pin Tab", {
    menu: "Tab",
    titles: ["Pin Tab", "Pin Selected Tab", "Unpin Tab", "Unpin Selected Tab"],
  });
}

export async function duplicateTab() {
  await clickMenuItemOrThrow("Duplicate Tab", { menu: "Tab", titles: ["Duplicate Tab", "Duplicate Selected Tab"] });
}

export async function moveTabToNewWindow() {
  await clickMenuItemOrThrow("Move Tab to New Window", {
    menu: "Tab",
    titles: ["Move Tab to New Window", "Move Tabs to New Window", "Move Selected Tabs to New Window"],
  });
}

export async function closeOtherTabs() {
  await clickMenuItemOrThrow("Close Other Tabs", { menu: "Tab", titles: ["Close Other Tabs"] });
}

export async function closeTabsToTheRight() {
  await clickMenuItemOrThrow("Close Tabs to the Right", {
    menu: "Tab",
    titles: ["Close Tabs to the Right", "Close Tabs Below"],
  });
}

export async function reopenClosedTab() {
  await clickMenuItemOrThrow("Reopen Closed Tab", { menu: "File", keyEquivalent: { char: "T", modifiers: 1 } });
}

export async function toggleVerticalTabsSidebar() {
  await clickMenuItemOrThrow("Toggle Vertical Tabs Sidebar", {
    menu: "View",
    keyEquivalent: { char: "L", modifiers: 1 },
    titles: ["Collapse Vertical Tabs", "Expand Vertical Tabs"],
  });
}

export async function muteOrUnmuteSite() {
  await clickMenuItemOrThrow("Mute Site", {
    menu: "Tab",
    titles: ["Mute Site", "Mute Selected Site", "Unmute Site", "Unmute Selected Site"],
  });
}

export async function openUrlAsAppWindow(url: string) {
  await execFileAsync("open", ["-na", getBrowserName(), "--args", `--app=${url}`]);
}

export async function openTabAsAppWindow() {
  const { url } = await getActiveTab();
  await openUrlAsAppWindow(url);
}

export async function newWindow() {
  await clickMenuItemOrThrow("New Window", {
    menu: "File",
    keyEquivalent: { char: "N", modifiers: 0 },
    launchIfClosed: true,
  });
}

export async function newIncognitoWindow() {
  await clickMenuItemOrThrow("New Incognito Window", {
    menu: "File",
    keyEquivalent: { char: "N", modifiers: 1 },
    launchIfClosed: true,
  });
}

/** Splits the current tab, then loads the chosen URL (or search) into the new pane. */
export async function splitViewWith(urlOrQuery: string) {
  await addTabToSplitView();
  // The new pane takes a moment to become the active tab.
  await new Promise((resolve) => setTimeout(resolve, 800));
  await setActiveTabUrl(urlOrQuery);
}

/** Formats tabs as a Markdown bullet list of links. */
export function formatMarkdownList(tabs: { title: string; url: string }[]): string {
  return tabs.map((tab) => `- ${formatMarkdownLink(tab.title, tab.url)}`).join("\n");
}
