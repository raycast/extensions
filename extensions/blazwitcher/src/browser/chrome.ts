import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { BrowserEntry, BrowserId, Profile } from "../types";
import {
  CAPTURE_CONTEXT_SCRIPT,
  OPEN_URL_SCRIPT,
  FOCUS_TAB_SCRIPT,
  LIST_TABS_SCRIPT,
} from "./chrome-scripts";
import { discoverProfiles, isProfileId } from "./profiles";
import { enrichSessionTabs } from "./tab-groups";
import { browserDefinition } from "./registry";
import {
  browserErrorMessage,
  diagnoseChromeAutomationError,
} from "./chrome-automation";

const executeFile = promisify(execFile);

async function runJxa(script: string, payload: string, browserId: BrowserId) {
  try {
    const { stdout } = await executeFile(
      "/usr/bin/osascript",
      [
        "-l",
        "JavaScript",
        "-e",
        script,
        payload,
        browserDefinition(browserId).bundleId,
      ],
      {
        timeout: 15000,
        maxBuffer: 8 * 1024 * 1024,
      },
    );
    return stdout.trim();
  } catch (error) {
    if (browserId === "chrome")
      throw await diagnoseChromeAutomationError(error);
    throw error;
  }
}

export async function readTabs(
  includeIncognito: boolean,
  knownProfiles?: Profile[],
  browserId: BrowserId = "chrome",
): Promise<{ running: boolean; tabs: BrowserEntry[]; warnings?: string[] }> {
  const profiles =
    knownProfiles ??
    (await discoverProfiles(browserDefinition(browserId).root)
      .then(({ profiles }) => profiles)
      .catch(() => []));
  const { running, tabs, startedAt } = JSON.parse(
    await runJxa(LIST_TABS_SCRIPT, String(includeIncognito), browserId),
  ) as { running: boolean; tabs: BrowserEntry[]; startedAt?: number };
  const live = tabs.map((tab) => ({
    ...tab,
    browserId,
    ...(browserId === "egolite" && !tab.title?.trim() && { title: tab.url }),
  }));
  if (!running || (!live.length && browserId !== "egolite") || !startedAt)
    return { running, tabs: live };
  return {
    running,
    tabs: await enrichSessionTabs(
      live,
      profiles.map((p) => ({ ...p, browserId })),
      startedAt,
    ).catch(() => live),
  };
}

export interface ChromeContext {
  browserId?: BrowserId;
  windowId: string;
  tabId: string;
}

export async function captureChromeContext(
  browserId: BrowserId = "chrome",
): Promise<ChromeContext | null> {
  const target = JSON.parse(
    await runJxa(CAPTURE_CONTEXT_SCRIPT, "", browserId),
  );
  return target && { ...target, browserId };
}

function validateUrl(url: string) {
  const parsed = new URL(url);
  if (
    !["http:", "https:", "file:", "chrome:", "about:"].includes(parsed.protocol)
  ) {
    throw new Error(
      "This URL type cannot be opened directly. Copy the URL and open it manually.",
    );
  }
}

export async function openCapturedUrl(
  url: string,
  mode: "newTab" | "here",
  target: ChromeContext | null,
  browserId: BrowserId = "chrome",
) {
  if (target && (target.browserId ?? "chrome") !== browserId)
    throw new Error("INVALID_TARGET");
  validateUrl(url);
  await runJxa(
    OPEN_URL_SCRIPT,
    JSON.stringify({ mode, url, target }),
    browserId,
  );
}

export function openUrlArguments(entry: BrowserEntry): string[] {
  validateUrl(entry.url);
  const browserId = entry.browserId ?? "chrome";
  if (
    !entry.profile ||
    (entry.profile.browserId ?? "chrome") !== browserId ||
    !isProfileId(entry.profile.id)
  )
    throw new Error(
      "No valid Chrome profile was found. Reopen the command and try again.",
    );
  return [
    "-n",
    "-b",
    browserDefinition(browserId).bundleId,
    "--args",
    `--profile-directory=${entry.profile.id}`,
    entry.url,
  ];
}

export async function navigateTo(entry: BrowserEntry) {
  if (entry.source === "tab") {
    if (!entry.tabId || !/^[1-9]\d*$/.test(entry.tabId))
      throw new Error("INVALID_TAB_ID");
    if (entry.windowId && !/^[1-9]\d*$/.test(entry.windowId))
      throw new Error("INVALID_TARGET");
    const target = entry.windowId
      ? JSON.stringify({
          tabId: entry.tabId,
          windowId: entry.windowId,
          ...(entry.browserId === "egolite" &&
            !entry.incognito &&
            entry.spaceId !== undefined &&
            Number.isSafeInteger(entry.spaceId) &&
            entry.spaceId >= 0 &&
            entry.profile?.browserId === "egolite" && {
              label: entry.spaceName || `Space ${entry.spaceId}`,
              profile: entry.profile.name,
            }),
        })
      : entry.tabId;
    await runJxa(FOCUS_TAB_SCRIPT, target, entry.browserId ?? "chrome");
  } else {
    await executeFile("/usr/bin/open", openUrlArguments(entry), {
      timeout: 10000,
    });
  }
}

export async function showEgoLite() {
  await executeFile(
    "/usr/bin/open",
    ["-b", browserDefinition("egolite").bundleId],
    { timeout: 5000 },
  );
}

export function describeError(
  error: unknown,
  browserId: BrowserId = "chrome",
): string {
  const message = describeChromeError(error);
  return browserId === "egolite"
    ? message.replace(/(Google )?Chrome/g, "ego lite")
    : message;
}

function describeChromeError(error: unknown): string {
  const message = browserErrorMessage(error);
  if (message.includes("EGO_ACCESSIBILITY_REQUIRED"))
    return "Allow Raycast in System Settings → Privacy & Security → Accessibility to switch Spaces.";
  if (message.includes("EGO_SPACE_UNAVAILABLE"))
    return "Could not identify a unique Space. Press ⌥S in ego lite, then refresh Tabs and Spaces.";
  if (message.includes("EGO_SPACE_NOT_FOCUSED"))
    return "Could not confirm the target Space and tab. Refresh Tabs and Spaces and try again.";
  if (message.includes("CHROME_RESTART_REQUIRED"))
    return "Chrome's app files changed while it was running. Restart Chrome, then choose Recheck Tab Access.";
  if (message.includes("-1743"))
    return `Could not access Chrome through macOS Automation. Check Raycast → Google Chrome in System Settings → Privacy & Security → Automation, then choose Recheck Tab Access.`;
  if (message.includes("TARGET_WINDOW_NOT_FOUND"))
    return "The Chrome window captured when this command opened has been closed. Reopen the command and try again.";
  if (message.includes("TARGET_TAB_NOT_FOUND"))
    return "The tab captured when this command opened has been closed or moved to another window. Reopen the command and try again.";
  if (message.includes("NO_CURRENT_TAB"))
    return "There was no active tab when this command opened. Use Open in New Tab.";
  if (message.includes("INVALID_TARGET"))
    return "Invalid browser target. Reopen the command and try again.";
  if (message.includes("UNSUPPORTED_URL"))
    return "This URL type cannot be opened directly. Copy the URL and open it manually.";
  if (message.includes("TAB_NOT_FOUND"))
    return "This tab has been closed. Reopen the command.";
  if (message.includes("CHROME_NOT_RUNNING"))
    return "Chrome is not running. Start Chrome and reopen the command.";
  if (message.includes("TAB_MOVED_DURING_FOCUS"))
    return "The tab moved. Try again.";
  if (message.includes("TABS_CHANGED_DURING_READ"))
    return "Chrome tabs are changing. Reopen the command and try again.";
  if (message.includes("INVALID_TAB_ID"))
    return "Invalid tab ID. Reopen the command.";
  if (
    /EPERM|EACCES|authorization denied|unable to open database/i.test(message)
  )
    return `Could not read local Chrome data. Check file access permissions for Raycast.`;
  if (/locked|busy/i.test(message))
    return "Chrome history database is busy. Reopen the command later.";
  if (/ENOENT/.test(message))
    return "No Chrome profile directory was found. Start Google Chrome first.";
  if (/timed out|ETIMEDOUT|killed/.test(message))
    return "The Chrome operation timed out. Try again later.";
  if (message.startsWith("This URL type"))
    return "This URL type cannot be opened directly. Copy the URL and open it manually.";
  if (message.startsWith("No valid Chrome profile"))
    return "No valid Chrome profile was found. Reopen the command and try again.";
  return "Could not read or control Chrome. Reopen the command and try again. Available sources can still be searched.";
}
