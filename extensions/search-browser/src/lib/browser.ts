import { execFile } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { promisify } from "util";
import { Toast, getApplications, open, showToast } from "@raycast/api";
import { runAppleScript as runRaycastAppleScript } from "@raycast/utils";
import {
  RECORD_SEP,
  SearchAppPrefs,
  computeTabSwitchSteps,
  extractAppleScriptErrorMessage,
  getCommandNumberKeyCode,
  isAccessibilityPermissionError,
  isAutomationPermissionError,
  parseAppleScriptTabs,
  parseSearchAppPrefsXml,
} from "./applescript-parser";
import { SEARCH_BUNDLE_ID, SEARCH_DOWNLOAD_URL } from "./constants";
import { readSessionTabs } from "./storage";
import { OpenTabsResult, SearchTab } from "./types";

const execFileAsync = promisify(execFile);

export {
  computeTabSwitchSteps,
  extractAppleScriptErrorMessage,
  getCommandNumberKeyCode,
  isAccessibilityPermissionError,
  isAutomationPermissionError,
  parseAppleScriptTabs,
  parseSearchAppPrefsXml,
};

/**
 * Execute an AppleScript via `@raycast/utils`'s `runAppleScript`, passing all dynamic values
 * cleanly through `argv` (`on run argv`) and surfacing only stderr on failure.
 */
async function executeAppleScript(script: string, args: string[] = [], timeout = 8000): Promise<string> {
  try {
    return await runRaycastAppleScript(script, args, { timeout });
  } catch (error) {
    throw new Error(extractAppleScriptErrorMessage(error));
  }
}

function appHasBundleId(appPath: string, bundleId: string): boolean {
  try {
    const plistPath = path.join(appPath, "Contents", "Info.plist");
    if (!fs.existsSync(plistPath)) return false;
    const raw = fs.readFileSync(plistPath, "utf8");
    return raw.includes(`<string>${bundleId}</string>`);
  } catch {
    return false;
  }
}

/**
 * Check whether Search Browser is installed on this Mac (verifying CFBundleIdentifier on the fast path).
 */
export async function isSearchBrowserInstalled(): Promise<boolean> {
  const candidates = ["/Applications/Search.app", path.join(os.homedir(), "Applications", "Search.app")];
  for (const appPath of candidates) {
    if (appHasBundleId(appPath, SEARCH_BUNDLE_ID)) {
      return true;
    }
  }
  try {
    const apps = await getApplications();
    return apps.some((app) => app.bundleId === SEARCH_BUNDLE_ID);
  } catch {
    return false;
  }
}

/**
 * Show a consistent failure toast with a direct download action when Search Browser is not installed.
 */
export async function showNotInstalledToast(): Promise<void> {
  await showToast({
    style: Toast.Style.Failure,
    title: "Search Browser is not installed",
    message: "Download it from searchbrowser.app",
    primaryAction: {
      title: "Download Search Browser",
      onAction: () => open(SEARCH_DOWNLOAD_URL),
    },
  });
}

/**
 * Check whether Search Browser is currently running (does not launch the app).
 */
export async function isSearchBrowserRunning(): Promise<boolean> {
  try {
    const result = await executeAppleScript('application id "com.officecommun.search" is running');
    return result.trim().toLowerCase() === "true";
  } catch {
    return false;
  }
}

let cachedAppPrefs: { checkedAt: number; ttlMs: number; value: SearchAppPrefs } | null = null;
let inflightAppPrefs: Promise<SearchAppPrefs> | null = null;
const PREF_CACHE_TTL_MS = 20_000;
const PREF_FALLBACK_TTL_MS = 5_000;

/**
 * Read Search Browser's live macOS preferences via `defaults export com.officecommun.search -` (XML1).
 * Works reliably even when the plist contains Date/Data values that `plutil -convert json` rejects.
 */
export async function readSearchAppPrefs(): Promise<SearchAppPrefs> {
  const now = Date.now();
  if (cachedAppPrefs && now - cachedAppPrefs.checkedAt < cachedAppPrefs.ttlMs) {
    return cachedAppPrefs.value;
  }
  if (inflightAppPrefs) {
    return inflightAppPrefs;
  }

  inflightAppPrefs = (async () => {
    try {
      const { stdout } = await execFileAsync("defaults", ["export", SEARCH_BUNDLE_ID, "-"], {
        timeout: 1500,
        maxBuffer: 2 * 1024 * 1024,
      });
      const value = parseSearchAppPrefsXml(stdout);
      cachedAppPrefs = { checkedAt: Date.now(), ttlMs: PREF_CACHE_TTL_MS, value };
      return value;
    } catch {
      const fallback: SearchAppPrefs = {
        linksLittle: true,
        linksReuseTabs: false,
        spacesUseCommandNumbers: false,
      };
      cachedAppPrefs = { checkedAt: Date.now(), ttlMs: PREF_FALLBACK_TTL_MS, value: fallback };
      return fallback;
    } finally {
      inflightAppPrefs = null;
    }
  })();

  return inflightAppPrefs;
}

const NOT_RUNNING_SENTINEL = "__SEARCH_NOT_RUNNING__";

// Note: `application id "com.officecommun.search"` must remain a compile-time literal so AppleScript loads Search.sdef.
const LIVE_TABS_SCRIPT = `
if application id "com.officecommun.search" is not running then return "__SEARCH_NOT_RUNNING__"
set fieldSep to character id 31
set recordSep to character id 30
set output to ""
tell application id "com.officecommun.search"
  repeat with w in windows
    set wid to 0
    try
      set wid to id of w
    end try
    set sp to ""
    try
      set spVal to space of w
      if spVal is not missing value then set sp to spVal as text
    end try
    set pr to ""
    try
      set prVal to profile of w
      if prVal is not missing value then set pr to prVal as text
    end try
    set ct to missing value
    try
      set ct to current tab of w
    end try
    set tabRefs to {}
    set tabUrls to {}
    set tabNames to {}
    try
      set tabRefs to tabs of w
      set tabUrls to URL of tabs of w
      set tabNames to name of tabs of w
    end try
    set activeIdx to 0
    if ct is not missing value then
      repeat with i from 1 to count of tabRefs
        try
          if item i of tabRefs is ct then
            set activeIdx to i
            exit repeat
          end if
        end try
      end repeat
    end if
    repeat with i from 1 to count of tabUrls
      set tUrl to ""
      set tName to ""
      try
        set rawUrl to item i of tabUrls
        if rawUrl is not missing value then set tUrl to rawUrl as text
      end try
      try
        set rawName to item i of tabNames
        if rawName is not missing value then set tName to rawName as text
      end try
      set isActive to "0"
      if i is activeIdx then set isActive to "1"
      set output to output & wid & fieldSep & i & fieldSep & sp & fieldSep & pr & fieldSep & isActive & fieldSep & tName & fieldSep & tUrl & recordSep
    end repeat
  end repeat
end tell
return output
`;

/**
 * Fetch live open tabs from Search Browser in ONE single osascript invocation.
 */
async function queryLiveOpenTabsSingleShot(): Promise<{ tabs: SearchTab[]; isRunning: boolean }> {
  const raw = await executeAppleScript(LIVE_TABS_SCRIPT);
  if (raw.trim() === NOT_RUNNING_SENTINEL) {
    return { tabs: [], isRunning: false };
  }
  return { tabs: parseAppleScriptTabs(raw), isRunning: true };
}

/**
 * Return live open tabs if Search is running, otherwise fall back to saved session tabs from disk.
 * Surfaces Automation permission denials explicitly instead of masking stale session tabs as live.
 */
export async function getOpenTabsWithFallback(): Promise<OpenTabsResult> {
  void readSearchAppPrefs();

  try {
    const { tabs, isRunning } = await queryLiveOpenTabsSingleShot();
    if (!isRunning) {
      return { tabs: readSessionTabs(), isRunning: false, permissionDenied: false };
    }
    return { tabs, isRunning: true, permissionDenied: false };
  } catch (error) {
    if (isAutomationPermissionError(error)) {
      return { tabs: readSessionTabs(), isRunning: true, permissionDenied: true };
    }
    return { tabs: readSessionTabs(), isRunning: false, permissionDenied: false };
  }
}

const FOCUSED_TAB_SCRIPT = `
if application id "com.officecommun.search" is not running then return "__SEARCH_NOT_RUNNING__"
set fieldSep to character id 31
tell application id "com.officecommun.search"
  repeat with w in windows
    try
      set ct to current tab of w
      if ct is not missing value then
        set tUrl to ""
        set tName to ""
        try
          set rawUrl to URL of ct
          if rawUrl is not missing value then set tUrl to rawUrl as text
        end try
        try
          set rawName to name of ct
          if rawName is not missing value then set tName to rawName as text
        end try
        if tUrl is not "" then
          set wid to 0
          try
            set wid to id of w
          end try
          set sp to ""
          try
            set spVal to space of w
            if spVal is not missing value then set sp to spVal as text
          end try
          set pr to ""
          try
            set prVal to profile of w
            if prVal is not missing value then set pr to prVal as text
          end try
          return (wid as text) & fieldSep & "1" & fieldSep & sp & fieldSep & pr & fieldSep & "1" & fieldSep & tName & fieldSep & tUrl
        end if
      end if
    end try
  end repeat
  return ""
end tell
`;

/**
 * Return the currently active tab in Search Browser's frontmost browser window in a single osascript call.
 */
export async function getFocusedTab(): Promise<SearchTab | null> {
  const raw = await executeAppleScript(FOCUSED_TAB_SCRIPT);
  if (raw.trim() === NOT_RUNNING_SENTINEL) return null;
  const parsed = parseAppleScriptTabs(raw + RECORD_SEP);
  return parsed[0] ?? null;
}

const VERIFIED_KEY_SWITCH_SCRIPT = `
on run argv
  set targetWinId to (item 1 of argv) as integer
  set targetIdx to (item 2 of argv) as integer
  set targetUrl to item 3 of argv
  set keyCodeNum to (item 4 of argv) as integer

  tell application id "com.officecommun.search"
    if not running then error "SEARCH_NOT_RUNNING"
    set matchedWin to missing value
    set matchedWinTitle to ""
    set winCount to count of windows
    repeat with w in windows
      try
        if (id of w) is targetWinId then
          set matchedWin to w
          exit repeat
        end if
      end try
    end repeat
    if matchedWin is missing value then error "INDEX_STALE"
    set tabUrls to URL of tabs of matchedWin
    if targetIdx > (count of tabUrls) then error "INDEX_STALE"
    considering case
      if (item targetIdx of tabUrls as text) is not targetUrl then error "INDEX_STALE"
    end considering
    try
      set ct to current tab of matchedWin
      if ct is not missing value then
        set rawCtName to name of ct
        if rawCtName is not missing value then set matchedWinTitle to rawCtName as text
      end if
    end try
    activate
  end tell

  tell application "System Events"
    set procs to (every application process whose bundle identifier is "com.officecommun.search")
    if (count of procs) is 0 then error "PROCESS_NOT_FOUND"
    set targetProc to item 1 of procs
    tell targetProc
      set frontmost to true
      if winCount > 1 then
        if matchedWinTitle is "" then error "WINDOW_AMBIGUOUS"
        set matchedAxWins to {}
        repeat with sw in windows
          try
            if (subrole of sw is "AXStandardWindow") and ((name of sw as text) is matchedWinTitle) then
              set end of matchedAxWins to sw
            end if
          end try
        end repeat
        if (count of matchedAxWins) is not 1 then error "WINDOW_AMBIGUOUS"
        perform action "AXRaise" of item 1 of matchedAxWins
      end if
      repeat 15 times
        if frontmost then exit repeat
        delay 0.02
      end repeat
    end tell
    key code keyCodeNum using command down
  end tell
end run
`;

const STEP_TAB_SWITCH_SCRIPT = `
on run argv
  set targetWinId to (item 1 of argv) as integer
  set hintTabIdx to (item 2 of argv) as integer
  set targetUrl to item 3 of argv

  tell application id "com.officecommun.search"
    if not running then error "SEARCH_NOT_RUNNING"
    set matchedWin to missing value
    set matchedWinTitle to ""
    set winCount to count of windows
    set activeIdx to 0
    set targetIdx to 0

    considering case
      repeat with w in windows
        set wid to 0
        try
          set wid to id of w
        end try
        if wid is targetWinId then
          try
            set urls to URL of tabs of w
            if hintTabIdx <= (count of urls) and ((item hintTabIdx of urls as text) is targetUrl) then
              set matchedWin to w
              set targetIdx to hintTabIdx
            else
              repeat with i from 1 to count of urls
                if (item i of urls as text) is targetUrl then
                  set matchedWin to w
                  set targetIdx to i
                  exit repeat
                end if
              end repeat
            end if
          end try
          exit repeat
        end if
      end repeat

      if matchedWin is missing value then
        repeat with w in windows
          try
            set urls to URL of tabs of w
            repeat with i from 1 to count of urls
              if (item i of urls as text) is targetUrl then
                set matchedWin to w
                set targetIdx to i
                exit repeat
              end if
            end repeat
          end try
          if matchedWin is not missing value then exit repeat
        end repeat
      end if
    end considering

    if matchedWin is missing value then error "TAB_NOT_FOUND"

    set tabRefs to tabs of matchedWin
    set ct to missing value
    try
      set ct to current tab of matchedWin
    end try

    if ct is not missing value then
      try
        set rawCtName to name of ct
        if rawCtName is not missing value then set matchedWinTitle to rawCtName as text
      end try
      repeat with i from 1 to count of tabRefs
        try
          if item i of tabRefs is ct then
            set activeIdx to i
            exit repeat
          end if
        end try
      end repeat
    end if

    if activeIdx is 0 then error "ACTIVE_TAB_UNKNOWN"
    activate
  end tell

  set delta to targetIdx - activeIdx

  tell application "System Events"
    set procs to (every application process whose bundle identifier is "com.officecommun.search")
    if (count of procs) is 0 then error "PROCESS_NOT_FOUND"
    tell item 1 of procs
      set frontmost to true
      if winCount > 1 then
        if matchedWinTitle is "" then error "WINDOW_AMBIGUOUS"
        set matchedAxWins to {}
        repeat with sw in windows
          try
            if (subrole of sw is "AXStandardWindow") and ((name of sw as text) is matchedWinTitle) then
              set end of matchedAxWins to sw
            end if
          end try
        end repeat
        if (count of matchedAxWins) is not 1 then error "WINDOW_AMBIGUOUS"
        perform action "AXRaise" of item 1 of matchedAxWins
      end if
      if delta > 0 then
        repeat delta times
          click menu item "Next Tab" of menu "Tabs" of menu bar 1
        end repeat
      else if delta < 0 then
        repeat (-delta) times
          click menu item "Previous Tab" of menu "Tabs" of menu bar 1
        end repeat
      end if
    end tell
  end tell
end run
`;

/**
 * Focus an existing open tab in Search Browser without opening a duplicate tab or Little Window.
 * All dynamic browser values are passed via AppleScript argv (never interpolated into script text).
 * Multi-window raises require an unambiguous 1-to-1 AXStandardWindow match; ambiguous windows fall back safely.
 */
export async function focusOpenTab(
  tab: SearchTab,
  options: { hasPinnedTabs?: boolean; skipFastKeyCode?: boolean } = {}
): Promise<void> {
  const prefs = await readSearchAppPrefs();

  // Tier 1: Search's native "Go to a tab that has the page" with Small Windows disabled (~70ms, idempotent)
  if (!prefs.linksLittle && prefs.linksReuseTabs) {
    await openUrlInSearch(tab.url);
    return;
  }

  const winIdArg = String(Math.max(0, Math.floor(tab.windowId)));
  const tabIdxArg = String(Math.max(1, Math.floor(tab.tabIndex)));
  const cmdKeyCode = options.skipFastKeyCode
    ? null
    : getCommandNumberKeyCode(tab, {
        spacesUseCommandNumbers: prefs.spacesUseCommandNumbers,
        hasPinnedTabs: Boolean(options.hasPinnedTabs),
      });

  // Tier 2: Verified hardware Cmd+1..9 jump via argv
  if (cmdKeyCode !== null) {
    try {
      await executeAppleScript(VERIFIED_KEY_SWITCH_SCRIPT, [winIdArg, tabIdxArg, tab.url, String(cmdKeyCode)]);
      return;
    } catch (err) {
      const msg = extractAppleScriptErrorMessage(err);
      if (isAccessibilityPermissionError(err)) {
        throw new Error(
          "Grant Raycast Accessibility permission in System Settings → Privacy & Security → Accessibility to switch directly to background tabs."
        );
      }
      if (msg.includes("WINDOW_AMBIGUOUS") || msg.includes("SEARCH_NOT_RUNNING")) {
        await openUrlInSearch(tab.url);
        return;
      }
      if (!msg.includes("INDEX_STALE")) {
        throw err;
      }
    }
  }

  // Tier 3: Live active-index query across all windows + Next/Previous Tab steps via argv
  try {
    await executeAppleScript(STEP_TAB_SWITCH_SCRIPT, [winIdArg, tabIdxArg, tab.url]);
  } catch (err) {
    const message = extractAppleScriptErrorMessage(err);
    if (
      message.includes("SEARCH_NOT_RUNNING") ||
      message.includes("TAB_NOT_FOUND") ||
      message.includes("ACTIVE_TAB_UNKNOWN") ||
      message.includes("WINDOW_AMBIGUOUS")
    ) {
      await openUrlInSearch(tab.url);
      return;
    }
    if (isAccessibilityPermissionError(err)) {
      throw new Error(
        "Grant Raycast Accessibility permission in System Settings → Privacy & Security → Accessibility to switch directly to background tabs."
      );
    }
    throw err;
  }
}

/**
 * Thrown by `closeOpenTab` when the target tab is no longer open (or Search isn't running), so nothing was closed.
 */
export class TabNoLongerOpenError extends Error {
  constructor(message = "This tab is no longer open or has navigated in Search Browser. Nothing was closed.") {
    super(message);
    this.name = "TabNoLongerOpenError";
  }
}

// Single-shot safe close script: preflights strictly inside targetWinId without changing focus,
// matching exact URL occurrence so a stale duplicate row never closes another copy.
// Fast path (2A, silent background close): when targetWinId is already Search's main standard window,
// switches tabs and presses File → Close Tab via Accessibility AXPress in the background without
// activating Search or taking focus away from Raycast. Once Close Tab is pressed, never retries in 2B.
// Fallback path (2B, foreground): for non-front/minimized Search windows or switching away from
// a private tab via Cmd+1..9, activates Search, re-finds and un-minimizes/raises the exact AX window,
// verifies window ID + AXFocusedWindow + exact case-sensitive URL, clicks Close Tab, confirms tab
// count dropped, and snaps Raycast back to the front.
const CLOSE_TAB_SINGLE_SHOT_SCRIPT = `
on run argv
  set targetWinId to (item 1 of argv) as integer
  set hintTabIdx to (item 2 of argv) as integer
  set targetUrl to item 3 of argv
  set cmdKeyCode to (item 4 of argv) as integer
  set expectedOcc to (item 5 of argv) as integer
  set expectedUrlCount to (item 6 of argv) as integer

  -- 1. Preflight without taking focus from Raycast: confirm Search is running and target tab still exists in targetWinId
  if application id "com.officecommun.search" is not running then error "SEARCH_NOT_RUNNING"

  set matchedWin to missing value
  set matchedWinId to 0
  set matchedWinTitle to ""
  set winCount to 0
  set frontWinId to 0
  set initialTabCount to 0
  set activeIdx to 0
  set targetIdx to 0

  tell application id "com.officecommun.search"
    set winCount to count of windows
    if winCount > 0 then
      try
        set frontWinId to id of window 1
      end try
    end if
    considering case
      repeat with w in windows
        set wid to 0
        try
          set wid to id of w
        end try
        if wid is targetWinId then
          try
            set urls to URL of tabs of w
            set initialTabCount to count of urls
            set matchingIdxs to {}
            repeat with i from 1 to initialTabCount
              set rawU to item i of urls
              if rawU is not missing value and (rawU as text) is targetUrl then
                set end of matchingIdxs to i
              end if
            end repeat
            set matchCount to count of matchingIdxs
            if matchCount >= expectedUrlCount and matchCount >= expectedOcc and expectedOcc > 0 then
              set matchedWin to w
              set matchedWinId to wid
              set targetIdx to item expectedOcc of matchingIdxs
            end if
          end try
          exit repeat
        end if
      end repeat
    end considering

    if matchedWin is missing value then error "TAB_NOT_FOUND"

    set tabRefs to tabs of matchedWin
    set ct to missing value
    try
      set ct to current tab of matchedWin
    end try
    if ct is not missing value then
      try
        set rawCtName to name of ct
        if rawCtName is not missing value then set matchedWinTitle to rawCtName as text
      end try
      repeat with i from 1 to count of tabRefs
        try
          if item i of tabRefs is ct then
            set activeIdx to i
            exit repeat
          end if
        end try
      end repeat
    end if
  end tell

  -- Probe Accessibility permission and Close Tab menu existence BEFORE changing focus
  tell application "System Events"
    set procs to (every application process whose bundle identifier is "com.officecommun.search")
    if (count of procs) is 0 then error "SEARCH_NOT_RUNNING"
    set targetProc to item 1 of procs
    if not (exists menu item "Close Tab" of menu "File" of menu bar 1 of targetProc) then error "MENU_ITEM_DISABLED"
  end tell

  -- Reject ambiguous multi-window selection BEFORE touching any window
  set stdWinCount to 0
  tell application "System Events"
    tell targetProc
      repeat with sw in windows
        try
          if subrole of sw is "AXStandardWindow" then set stdWinCount to stdWinCount + 1
        end try
      end repeat
      if stdWinCount > 1 or winCount > 1 then
        if matchedWinTitle is "" then error "WINDOW_AMBIGUOUS"
        set matchWinTitleCount to 0
        considering case
          repeat with sw in windows
            try
              if (subrole of sw is "AXStandardWindow") and ((name of sw as text) is matchedWinTitle) then
                set matchWinTitleCount to matchWinTitleCount + 1
              end if
            end try
          end repeat
        end considering
        if matchWinTitleCount is not 1 then error "WINDOW_AMBIGUOUS"
      end if
    end tell
  end tell

  set startActiveIdx to activeIdx
  set needSwitch to (targetIdx is not activeIdx)
  -- Hardware keyCode 25 is Cmd+9 (jumps to last tab), so only allow it when targetIdx is still the last listed tab
  set useFastKey to (cmdKeyCode > 0 and targetIdx is hintTabIdx and ((cmdKeyCode is not 25) or (targetIdx is initialTabCount)))

  -- Determine whether we can close silently in the background without activating Search Browser
  set canCloseInBackground to false
  if matchedWinId is frontWinId and ((not needSwitch) or (activeIdx > 0)) then
    tell application "System Events"
      tell targetProc
        set mainWin to missing value
        try
          set mainWin to value of attribute "AXMainWindow"
        end try
        if mainWin is not missing value then
          set mainSubrole to ""
          set mainMin to false
          set mainTitle to ""
          try
            set mainSubrole to subrole of mainWin as text
          end try
          try
            set mainMin to (value of attribute "AXMinimized" of mainWin) is true
          end try
          try
            set mainTitle to name of mainWin as text
          end try
          if mainSubrole is "AXStandardWindow" and (not mainMin) then
            considering case
              if stdWinCount > 1 then
                if matchedWinTitle is not "" and mainTitle is matchedWinTitle then set canCloseInBackground to true
              else if matchedWinTitle is "" or mainTitle is matchedWinTitle then
                set canCloseInBackground to true
              end if
            end considering
          end if
        end if
      end tell
    end tell
  end if

  if (not canCloseInBackground) and needSwitch and (not useFastKey) and activeIdx is 0 then error "ACTIVE_TAB_UNKNOWN"

  -- 2A. Silent background close path: never activates Search and keeps Raycast focused on screen
  if canCloseInBackground then
    set bgClosed to false
    set closePressed to false
    set bgSwitched to false
    set preCloseCount to initialTabCount

    try
      if needSwitch then
        set delta to targetIdx - activeIdx
        tell application "System Events"
          tell targetProc
            if delta > 0 then
              repeat delta times
                perform action "AXPress" of menu item "Next Tab" of menu "Tabs" of menu bar 1
              end repeat
              set bgSwitched to true
            else if delta < 0 then
              repeat (-delta) times
                perform action "AXPress" of menu item "Previous Tab" of menu "Tabs" of menu bar 1
              end repeat
              set bgSwitched to true
            end if
          end tell
        end tell
      end if

      set verifiedName to missing value
      repeat 25 times
        set verifiedName to my frontTabNameIfUrlMatches(targetUrl, matchedWinId)
        if verifiedName is not missing value then exit repeat
        delay 0.015
      end repeat

      if verifiedName is missing value then
        -- One corrective pass in case a hidden private tab shifted the step count
        set curActiveIdx to my activeTabIndexInWindow(matchedWinId)
        if curActiveIdx > 0 and curActiveIdx is not targetIdx then
          set delta to targetIdx - curActiveIdx
          tell application "System Events"
            tell targetProc
              if delta > 0 then
                repeat delta times
                  perform action "AXPress" of menu item "Next Tab" of menu "Tabs" of menu bar 1
                end repeat
              else if delta < 0 then
                repeat (-delta) times
                  perform action "AXPress" of menu item "Previous Tab" of menu "Tabs" of menu bar 1
                end repeat
              end if
            end tell
          end tell
          repeat 15 times
            set verifiedName to my frontTabNameIfUrlMatches(targetUrl, matchedWinId)
            if verifiedName is not missing value then exit repeat
            delay 0.015
          end repeat
        end if
      end if

      if verifiedName is not missing value then
        -- Confirm AXMainWindow matches verifiedName (allowing a brief tick for SwiftUI title sync after background switch)
        set mainWinVerified to false
        tell application "System Events"
          tell targetProc
            repeat 12 times
              set mainWin to missing value
              try
                set mainWin to value of attribute "AXMainWindow"
              end try
              if mainWin is not missing value then
                set mainSubrole to ""
                set mainMin to false
                set mainTitle to ""
                try
                  set mainSubrole to subrole of mainWin as text
                end try
                try
                  set mainMin to (value of attribute "AXMinimized" of mainWin) is true
                end try
                try
                  set mainTitle to name of mainWin as text
                end try
                if mainSubrole is "AXStandardWindow" and (not mainMin) then
                  considering case
                    if stdWinCount > 1 then
                      if verifiedName is not "" and mainTitle is verifiedName then
                        set mainWinVerified to true
                        exit repeat
                      end if
                    else if verifiedName is "" or mainTitle is verifiedName then
                      set mainWinVerified to true
                      exit repeat
                    end if
                  end considering
                end if
              end if
              delay 0.015
            end repeat

            if mainWinVerified then
              set closeItem to menu item "Close Tab" of menu "File" of menu bar 1
              if enabled of closeItem then
                set preCloseCount to my windowTabCount(matchedWinId)
                if (my frontTabNameIfUrlMatches(targetUrl, matchedWinId)) is not missing value then
                  perform action "AXPress" of closeItem
                  set closePressed to true
                  repeat 24 times
                    set postCount to my windowTabCount(matchedWinId)
                    if postCount < 0 or (preCloseCount > 0 and postCount < preCloseCount) then
                      set bgClosed to true
                      exit repeat
                    end if
                    delay 0.015
                  end repeat
                end if
              end if
            end if
          end tell
        end tell
      end if
    end try

    if bgClosed then return "CLOSED"

    -- CRITICAL: Once Close Tab was actually pressed, never fall through to 2B and risk double-closing a neighbour tab.
    if closePressed then
      repeat 40 times
        set postCount to my windowTabCount(matchedWinId)
        if postCount < 0 or (preCloseCount > 0 and postCount < preCloseCount) then return "CLOSED"
        delay 0.025
      end repeat
      error "CLOSE_UNCONFIRMED"
    end if

    -- Refresh live activeIdx before deciding whether foreground fallback can help
    set activeIdx to my activeTabIndexInWindow(matchedWinId)
    set needSwitch to (targetIdx is not activeIdx)
    if needSwitch and (not useFastKey) and activeIdx is 0 then
      error "ACTIVE_TAB_UNKNOWN"
    end if
    -- If background stepping failed to verify and we have no fast-key advantage in foreground, restore start tab and fail cleanly
    if bgSwitched and needSwitch and (not useFastKey) then
      if activeIdx > 0 and startActiveIdx > 0 and activeIdx is not startActiveIdx then
        set restoreDelta to startActiveIdx - activeIdx
        try
          tell application "System Events"
            tell targetProc
              if restoreDelta > 0 then
                repeat restoreDelta times
                  perform action "AXPress" of menu item "Next Tab" of menu "Tabs" of menu bar 1
                end repeat
              else if restoreDelta < 0 then
                repeat (-restoreDelta) times
                  perform action "AXPress" of menu item "Previous Tab" of menu "Tabs" of menu bar 1
                end repeat
              end if
            end tell
          end tell
        end try
      end if
      error "ACTIVE_TAB_MISMATCH"
    end if
  end if

  -- 2B. Foreground fallback path: activate Search, re-find and un-minimize/raise exact window, switch, verify, click Close Tab, confirm close.
  -- Any error after activation snaps Raycast back before re-throwing.
  try
    set liveWinTitle to my currentTabTitleInWindow(matchedWinId)
    tell application id "com.officecommun.search" to activate
    tell application "System Events"
      tell targetProc
        set frontmost to true
        -- Re-find target AXStandardWindow dynamically (index references shift after un-minimizing)
        if stdWinCount <= 1 then
          repeat with sw in windows
            try
              if subrole of sw is "AXStandardWindow" then
                try
                  if (value of attribute "AXMinimized" of sw) is true then
                    set value of attribute "AXMinimized" of sw to false
                    delay 0.03
                  end if
                end try
                try
                  perform action "AXRaise" of sw
                end try
                exit repeat
              end if
            end try
          end repeat
        else
          if liveWinTitle is "" then error "WINDOW_AMBIGUOUS"
          set unminNeeded to false
          set matchIdx to 0
          set matchCount to 0
          set winIdx to 0
          considering case
            repeat with sw in windows
              set winIdx to winIdx + 1
              try
                if (subrole of sw is "AXStandardWindow") and ((name of sw as text) is liveWinTitle) then
                  set matchCount to matchCount + 1
                  set matchIdx to winIdx
                  try
                    if (value of attribute "AXMinimized" of sw) is true then set unminNeeded to true
                  end try
                end if
              end try
            end repeat
          end considering
          if matchCount is not 1 then error "WINDOW_AMBIGUOUS"
          if unminNeeded then
            try
              set value of attribute "AXMinimized" of window matchIdx to false
            on error
              error "WINDOW_UNVERIFIED"
            end try
            delay 0.04
          end if
          -- Re-lookup after un-minimizing because AX window list order changes
          set raisedWin to false
          set raiseCount to 0
          considering case
            repeat with sw in windows
              try
                if (subrole of sw is "AXStandardWindow") and ((name of sw as text) is liveWinTitle) then
                  set raiseCount to raiseCount + 1
                  try
                    perform action "AXRaise" of sw
                    set raisedWin to true
                  on error
                    error "WINDOW_UNVERIFIED"
                  end try
                end if
              end try
            end repeat
          end considering
          if raiseCount is not 1 or (not raisedWin) then error "WINDOW_AMBIGUOUS"
        end if

        repeat 20 times
          if frontmost then exit repeat
          delay 0.015
        end repeat
        if not frontmost then error "SEARCH_NOT_FRONTMOST"
      end tell

      set verifiedName to missing value
      if needSwitch then
        if useFastKey then
          key code cmdKeyCode using command down
          repeat 10 times
            set verifiedName to my frontTabNameIfUrlMatches(targetUrl, matchedWinId)
            if verifiedName is not missing value then exit repeat
            delay 0.015
          end repeat
          -- If private/pinned tabs shifted Cmd+1..9 numbering, fall back to Next/Previous Tab steps
          if verifiedName is missing value then
            set curActiveIdx to my activeTabIndexInWindow(matchedWinId)
            if curActiveIdx > 0 and curActiveIdx is not targetIdx then
              set delta to targetIdx - curActiveIdx
              tell targetProc
                if delta > 0 then
                  repeat delta times
                    click menu item "Next Tab" of menu "Tabs" of menu bar 1
                  end repeat
                else if delta < 0 then
                  repeat (-delta) times
                    click menu item "Previous Tab" of menu "Tabs" of menu bar 1
                  end repeat
                end if
              end tell
            end if
          end if
        else
          set delta to targetIdx - activeIdx
          tell targetProc
            if delta > 0 then
              repeat delta times
                click menu item "Next Tab" of menu "Tabs" of menu bar 1
              end repeat
            else if delta < 0 then
              repeat (-delta) times
                click menu item "Previous Tab" of menu "Tabs" of menu bar 1
              end repeat
            end if
          end tell
        end if
      end if
    end tell

    -- Verify frontmost browser window is matchedWinId and its active tab matches targetUrl (case-sensitive)
    if verifiedName is missing value then
      repeat 25 times
        set verifiedName to my frontTabNameIfUrlMatches(targetUrl, matchedWinId)
        if verifiedName is not missing value then exit repeat
        delay 0.015
      end repeat
    end if
    if verifiedName is missing value then error "ACTIVE_TAB_MISMATCH"

    set preCloseCount to my windowTabCount(matchedWinId)
    tell application "System Events"
      tell targetProc
        if not frontmost then error "SEARCH_NOT_FRONTMOST"
        set focusedWin to value of attribute "AXFocusedWindow"
        if focusedWin is missing value then error "WINDOW_UNVERIFIED"
        if (subrole of focusedWin) is not "AXStandardWindow" then error "WINDOW_UNVERIFIED"
        considering case
          if stdWinCount > 1 then
            if verifiedName is "" then error "WINDOW_AMBIGUOUS"
            if (name of focusedWin as text) is not verifiedName then error "WINDOW_UNVERIFIED"
          else if verifiedName is not "" then
            if (name of focusedWin as text) is not verifiedName then error "WINDOW_UNVERIFIED"
          end if
        end considering

        set closeItem to menu item "Close Tab" of menu "File" of menu bar 1
        if not (enabled of closeItem) then error "MENU_ITEM_DISABLED"

        -- Final URL + window ID re-check immediately before clicking Close Tab
        if (my frontTabNameIfUrlMatches(targetUrl, matchedWinId)) is missing value then error "ACTIVE_TAB_MISMATCH"

        click closeItem
      end tell
    end tell

    -- Confirm the tab actually closed (tab count dropped or window closed) before reporting success
    set closeConfirmed to false
    repeat 40 times
      set postCount to my windowTabCount(matchedWinId)
      if postCount < 0 or (preCloseCount > 0 and postCount < preCloseCount) then
        set closeConfirmed to true
        exit repeat
      end if
      delay 0.02
    end repeat
    if not closeConfirmed then error "CLOSE_UNCONFIRMED"
  on error errMsg number errNum
    try
      tell application id "com.raycast.macos" to activate
    end try
    error errMsg number errNum
  end try

  -- 3. Snap Raycast back to the front after foreground fallback
  try
    tell application id "com.raycast.macos" to activate
  end try
  return "CLOSED"
end run

on frontTabNameIfUrlMatches(targetUrl, expectedWinId)
  tell application id "com.officecommun.search"
    if not running then error "SEARCH_NOT_RUNNING"
    try
      if (count of windows) is 0 then return missing value
      set frontWin to window 1
      if (id of frontWin) is not expectedWinId then return missing value
      set ct to current tab of frontWin
      if ct is missing value then return missing value
      set rawUrl to URL of ct
      if rawUrl is missing value then return missing value
      considering case
        if (rawUrl as text) is not targetUrl then return missing value
      end considering
      set ctName to ""
      try
        set rawName to name of ct
        if rawName is not missing value then set ctName to rawName as text
      end try
      return ctName
    end try
  end tell
  return missing value
end frontTabNameIfUrlMatches

on currentTabTitleInWindow(expectedWinId)
  tell application id "com.officecommun.search"
    if not running then return ""
    try
      repeat with w in windows
        set wid to 0
        try
          set wid to id of w
        end try
        if wid is expectedWinId then
          set ct to current tab of w
          if ct is missing value then return ""
          set rawName to name of ct
          if rawName is missing value then return ""
          return rawName as text
        end if
      end repeat
    end try
  end tell
  return ""
end currentTabTitleInWindow

on windowTabCount(expectedWinId)
  tell application id "com.officecommun.search"
    if not running then return -1
    try
      repeat with w in windows
        set wid to 0
        try
          set wid to id of w
        end try
        if wid is expectedWinId then
          return count of (tabs of w)
        end if
      end repeat
    end try
  end tell
  return -1
end windowTabCount

on activeTabIndexInWindow(expectedWinId)
  tell application id "com.officecommun.search"
    if not running then return 0
    try
      repeat with w in windows
        set wid to 0
        try
          set wid to id of w
        end try
        if wid is expectedWinId then
          set ct to current tab of w
          if ct is missing value then return 0
          set tabRefs to tabs of w
          repeat with i from 1 to count of tabRefs
            try
              if item i of tabRefs is ct then return i
            end try
          end repeat
          return 0
        end if
      end repeat
    end try
  end tell
  return 0
end activeTabIndexInWindow
`;

const CLOSE_TAB_ACCESSIBILITY_MESSAGE =
  "Grant Raycast Accessibility permission in System Settings → Privacy & Security → Accessibility to close tabs in Search Browser.";
const CLOSE_TAB_UNVERIFIED_MESSAGE =
  "Couldn't confirm the tab was in front, so nothing was closed. Switch to it and press ⌘W instead.";
const CLOSE_TAB_UNCONFIRMED_MESSAGE =
  "Couldn't confirm the tab closed in Search Browser. Check Search Browser and try again.";

function toCloseTabError(err: unknown): Error {
  if (err instanceof TabNoLongerOpenError) return err;
  const message = extractAppleScriptErrorMessage(err);
  if (isAutomationPermissionError(err)) return err instanceof Error ? err : new Error(message);
  if (isAccessibilityPermissionError(err)) return new Error(CLOSE_TAB_ACCESSIBILITY_MESSAGE);
  if (message.includes("TAB_NOT_FOUND")) return new TabNoLongerOpenError();
  if (message.includes("SEARCH_NOT_RUNNING") || message.includes("PROCESS_NOT_FOUND")) {
    return new TabNoLongerOpenError("Search Browser is not running. Nothing was closed.");
  }
  if (message.includes("MENU_ITEM_DISABLED")) {
    return new Error('"Close Tab" is currently unavailable in Search Browser, so nothing was closed.');
  }
  if (message.includes("CLOSE_UNCONFIRMED")) {
    return new Error(CLOSE_TAB_UNCONFIRMED_MESSAGE);
  }
  if (
    message.includes("ACTIVE_TAB_MISMATCH") ||
    message.includes("WINDOW_UNVERIFIED") ||
    message.includes("SEARCH_NOT_FRONTMOST") ||
    message.includes("WINDOW_AMBIGUOUS") ||
    message.includes("ACTIVE_TAB_UNKNOWN")
  ) {
    return new Error(CLOSE_TAB_UNVERIFIED_MESSAGE);
  }
  return err instanceof Error ? err : new Error(message);
}

/**
 * Close a live open tab in Search Browser in ONE single-shot AppleScript invocation.
 * Preflights strictly inside the tab's original window without changing focus, closes silently in
 * the background via Accessibility AXPress when targeting Search's main window (keeping Raycast
 * open and focused), and falls back to a verified foreground close + Raycast reactivation for
 * background/minimized windows.
 */
export async function closeOpenTab(
  tab: SearchTab,
  options: {
    hasPinnedTabs?: boolean;
    skipFastKeyCode?: boolean;
    expectedOccurrence?: number;
    expectedUrlCount?: number;
  } = {}
): Promise<void> {
  if (tab.source !== "live") {
    throw new Error("Only live open tabs can be closed.");
  }

  try {
    const prefs = await readSearchAppPrefs();
    const cmdKeyCode = options.skipFastKeyCode
      ? null
      : getCommandNumberKeyCode(tab, {
          spacesUseCommandNumbers: prefs.spacesUseCommandNumbers,
          hasPinnedTabs: Boolean(options.hasPinnedTabs),
        });
    const expectedOcc = Math.max(1, Math.floor(options.expectedOccurrence ?? tab.urlOccurrence ?? 1));
    const expectedUrlCount = Math.max(expectedOcc, Math.floor(options.expectedUrlCount ?? tab.windowUrlCount ?? 1));

    await executeAppleScript(
      CLOSE_TAB_SINGLE_SHOT_SCRIPT,
      [
        String(Math.max(0, Math.floor(tab.windowId))),
        String(Math.max(1, Math.floor(tab.tabIndex))),
        tab.url,
        String(cmdKeyCode ?? 0),
        String(expectedOcc),
        String(expectedUrlCount),
      ],
      15_000
    );
  } catch (err) {
    throw toCloseTabError(err);
  }
}

/**
 * Open a URL in Search Browser via LaunchServices (no Accessibility permission required).
 */
export async function openUrlInSearch(url: string): Promise<void> {
  await execFileAsync("open", ["-b", SEARCH_BUNDLE_ID, url]);
}

/**
 * Launch or bring Search Browser to the front.
 */
export async function activateSearchBrowser(): Promise<void> {
  await execFileAsync("open", ["-b", SEARCH_BUNDLE_ID]);
}

const TRIGGER_MENU_SCRIPT = `
on run argv
  set menuName to item 1 of argv
  set itemName to item 2 of argv

  tell application id "com.officecommun.search" to activate
  tell application "System Events"
    set targetProc to missing value
    repeat 30 times
      set procs to (every application process whose bundle identifier is "com.officecommun.search")
      if (count of procs) > 0 then
        set candidate to item 1 of procs
        try
          if (count of menu bar items of menu bar 1 of candidate) > 0 then
            set targetProc to candidate
            exit repeat
          end if
        end try
      end if
      delay 0.1
    end repeat
    if targetProc is missing value then
      error "SEARCH_NOT_READY"
    end if
    tell targetProc
      set frontmost to true
      set targetItem to menu item itemName of menu menuName of menu bar 1
      if not (enabled of targetItem) then
        error "MENU_ITEM_DISABLED"
      end if
      click targetItem
    end tell
  end tell
end run
`;

/**
 * Trigger a Search Browser menu bar item (passing menu and item names via argv).
 */
export async function triggerSearchMenuItem(
  menuName: "File" | "Tabs" | "Bookmarks" | "History" | "View",
  itemName: string
): Promise<void> {
  try {
    await executeAppleScript(TRIGGER_MENU_SCRIPT, [menuName, itemName]);
  } catch (err) {
    const message = extractAppleScriptErrorMessage(err);
    if (message.includes("MENU_ITEM_DISABLED")) {
      throw new Error(`"${itemName}" is currently unavailable in Search Browser.`);
    }
    if (message.includes("SEARCH_NOT_READY")) {
      throw new Error("Search Browser did not become ready in time.");
    }
    if (isAccessibilityPermissionError(err)) {
      throw new Error(
        `Grant Raycast Accessibility permission in System Settings → Privacy & Security → Accessibility to trigger "${itemName}".`
      );
    }
    throw err;
  }
}

/**
 * Create a new Search Browser window.
 */
export async function createNewWindow(): Promise<void> {
  await triggerSearchMenuItem("File", "New Window");
}

/**
 * Open a new blank tab in Search Browser.
 */
export async function createNewTab(): Promise<void> {
  await triggerSearchMenuItem("File", "New Tab");
}

/**
 * Open a new private tab in Search Browser.
 */
export async function createNewPrivateTab(): Promise<void> {
  await triggerSearchMenuItem("File", "New Private Tab");
}

/**
 * Reopen the most recently closed tab in Search Browser.
 */
export async function reopenClosedTab(): Promise<void> {
  await triggerSearchMenuItem("File", "Reopen Closed Tab");
}
