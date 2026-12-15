import { Alert, Clipboard, confirmAlert } from "@raycast/api";
import { runChromeScript } from "./applescript";
import { getBrowserName } from "./browser";
import { readTabSessionInfo } from "./session";
import { formatMarkdownList } from "./tab-actions";
import { ChromeTab, closeChromeTabs, listChromeTabs } from "./tabs";

export function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
}

/** Copies every tab of the front window as a Markdown list of links. */
export async function copyWindowTabsAsMarkdown(): Promise<string> {
  const tabs = await listChromeTabs();
  const front = tabs.find((tab) => tab.isActive);
  if (!front) {
    throw new Error("No open tab found");
  }
  const windowTabs = tabs.filter((tab) => tab.windowId === front.windowId && /^https?:\/\//i.test(tab.url));
  await Clipboard.copy(formatMarkdownList(windowTabs));
  return `Copied ${windowTabs.length} tab${windowTabs.length === 1 ? "" : "s"} as Markdown`;
}

/** Tabs on the given host, leaving pinned tabs alone. */
export async function tabsOnHost(host: string): Promise<ChromeTab[]> {
  const [tabs, info] = await Promise.all([listChromeTabs(), readTabSessionInfo().catch(() => new Map())]);
  return tabs.filter((tab) => hostnameOf(tab.url) === host && !info.get(tab.id)?.pinned);
}

/** Confirms, then closes every unpinned tab on a host. `host` defaults to the active tab's site. */
export async function closeTabsFromSite(host?: string): Promise<string | undefined> {
  let site = host;
  if (!site) {
    const active = (await listChromeTabs()).find((tab) => tab.isActive);
    site = active ? hostnameOf(active.url) : "";
  }
  if (!site) {
    throw new Error("The current tab has no site to match");
  }
  const targets = await tabsOnHost(site);
  if (targets.length === 0) {
    return `No tabs on ${site}`;
  }
  const confirmed = await confirmAlert({
    title: `Close ${targets.length} tab${targets.length === 1 ? "" : "s"} from ${site}?`,
    message: "Pinned tabs are kept. You can bring them back with Restore Closed Tabs.",
    primaryAction: { title: "Close Tabs", style: Alert.ActionStyle.Destructive },
  });
  if (!confirmed) {
    return undefined;
  }
  await closeChromeTabs(targets, `Site: ${site}`);
  return `Closed ${targets.length} tab${targets.length === 1 ? "" : "s"} from ${site}`;
}

function appleScriptString(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

interface MergeGroup {
  targetWindowId: number;
  moving: ChromeTab[];
  windowCount: number;
}

async function planMerge(): Promise<MergeGroup[]> {
  const browser = getBrowserName();
  const [tabs, info, incognitoOutput] = await Promise.all([
    listChromeTabs(),
    readTabSessionInfo(),
    runChromeScript(`
      if application "${browser}" is not running then return ""
      set output to ""
      tell application "${browser}"
        repeat with w in windows
          if mode of w is "incognito" then set output to output & ((id of w) as text) & ","
        end repeat
      end tell
      return output
    `),
  ]);
  const incognito = new Set(incognitoOutput.split(",").filter(Boolean).map(Number));

  // Group normal windows by profile so tabs never cross profiles. Windows of unknown profile are left alone.
  const windowOrder: number[] = [];
  for (const tab of tabs) {
    if (!windowOrder.includes(tab.windowId) && !incognito.has(tab.windowId)) windowOrder.push(tab.windowId);
  }
  const groups = new Map<string, number[]>();
  for (const windowId of windowOrder) {
    const profile = tabs
      .filter((tab) => tab.windowId === windowId)
      .map((tab) => info.get(tab.id)?.profile)
      .find(Boolean);
    if (!profile) continue;
    groups.set(profile, [...(groups.get(profile) ?? []), windowId]);
  }

  const plans: MergeGroup[] = [];
  for (const windowIds of groups.values()) {
    if (windowIds.length < 2) continue;
    const frontWindow = tabs.find((tab) => tab.isActive)?.windowId;
    const target = frontWindow !== undefined && windowIds.includes(frontWindow) ? frontWindow : windowIds[0];
    const moving = tabs.filter(
      (tab) => windowIds.includes(tab.windowId) && tab.windowId !== target && !info.get(tab.id)?.pinned,
    );
    if (moving.length > 0) plans.push({ targetWindowId: target, moving, windowCount: windowIds.length - 1 });
  }
  return plans;
}

/** Confirms, then moves the tabs of each profile's extra windows into one window per profile. */
export async function mergeWindows(): Promise<string | undefined> {
  const plans = await planMerge();
  const tabCount = plans.reduce((sum, plan) => sum + plan.moving.length, 0);
  if (tabCount === 0) {
    return "No windows to merge";
  }
  const windowCount = plans.reduce((sum, plan) => sum + plan.windowCount, 0);
  const confirmed = await confirmAlert({
    title: `Merge ${windowCount} window${windowCount === 1 ? "" : "s"}?`,
    message: `Moves ${tabCount} tabs into one window per profile. Chrome can't move tabs directly, so they reopen and reload (page state is lost). Pinned tabs and incognito windows are left alone.`,
    primaryAction: { title: "Merge Windows" },
  });
  if (!confirmed) {
    return undefined;
  }

  const browser = getBrowserName();
  for (const plan of plans) {
    const creates = plan.moving
      .filter((tab) => tab.url !== "")
      .map((tab) => `make new tab at end of tabs of targetWin with properties {URL:${appleScriptString(tab.url)}}`)
      .join("\n");
    const result = await runChromeScript(`
      tell application "${browser}"
        set targetWin to missing value
        repeat with w in windows
          if ((id of w) as text) is "${plan.targetWindowId}" then set targetWin to w
        end repeat
        if targetWin is missing value then return "missing"
        set originalIndex to active tab index of targetWin
        ${creates}
        set active tab index of targetWin to originalIndex
        return "ok"
      end tell
    `);
    if (result.trim() !== "ok") {
      throw new Error("The target window is gone; nothing was closed");
    }
    await closeChromeTabs(plan.moving, "Merged windows");
  }
  return `Merged ${tabCount} tabs into ${plans.length} window${plans.length === 1 ? "" : "s"}`;
}
