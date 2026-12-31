export const supportedBrowsers = [
  "Arc",
  // Brave installs as `Brave Browser.app`, so that is the name reported by both
  // `getDefaultApplication` and the frontmost-process lookup, and the one
  // AppleScript needs in `tell application`.
  "Brave Browser",
  "Firefox",
  "Firefox Developer Edition",
  "Google Chrome",
  "Helium",
  "Microsoft Edge",
  "Mozilla Firefox",
  "Opera",
  "QQ",
  "Safari",
  // Search (searchbrowser.app) speaks Safari's AppleScript (windows, tabs,
  // URL), so it is read like Safari. Addressed by bundle id: a build of it
  // can carry another display name.
  "Search",
  "Sogou Explorer",
  "Vivaldi",
  "Yandex",
  "Zen",
  "Dia",
  "Ardia",
  "Aside",
  // Yab installs as `yab.app`, so `getDefaultApplication` reports the lowercase
  // name.
  "yab",
] as const;

export type SupportedBrowsers = (typeof supportedBrowsers)[number];

export const SEARCH_BUNDLE_ID = "com.officecommun.search";

// Bundle identifiers are interpolated into AppleScript, so anything outside
// the characters a real identifier can contain is rejected up front.
export const BUNDLE_ID_PATTERN = /^[A-Za-z0-9.-]+$/;

/** Marks a window that couldn't be scripted for its active tab's URL (e.g. a Little Arc window). */
export const UNSCRIPTABLE_WINDOW_MARKER = "UNSCRIPTABLE_WINDOW";
export const BROWSER_NOT_RUNNING_MARKER = "BROWSER_NOT_RUNNING";

/**
 * Safari exposes `tabs of window` in its AppleScript dictionary, so every
 * window and every tab can be enumerated instead of only reading the active
 * tab of the front window. Windows are returned frontmost-first; a window
 * without tabs (rare, but possible for utility/popup windows) is skipped
 * rather than aborting the whole script.
 */
export function getStandardTabsScript(appName: string, bundleId?: string): string {
  const target = bundleId ? `id "${bundleId}"` : `"${appName}"`;
  return `
    tell application ${target}
      set candidateList to {}
      repeat with w in windows
        try
          repeat with t in tabs of w
            try
              set end of candidateList to (URL of t)
            end try
          end repeat
        end try
      end repeat
      set AppleScript's text item delimiters to (ASCII character 31)
      set candidateString to candidateList as string
      set AppleScript's text item delimiters to ""
      return candidateString
    end tell
  `;
}

export function getOpenChromiumTabScript(bundleId: string, markerUrl: string, url: string): string {
  return `
    tell application id "${bundleId}"
      set normalWindows to every window whose mode is "normal"
      if normalWindows is {} then
        set URL of active tab of (make new window) to "${markerUrl}"
      else
        make new tab at end of tabs of (item 1 of normalWindows) with properties {URL:"${markerUrl}"}
      end if

      repeat with w in (get windows)
        repeat with candidateTabId in (get id of every tab of w)
          set tabId to contents of candidateTabId
          try
            set isCreatedTab to (URL of tab id tabId of w) is "${markerUrl}"
          on error
            set isCreatedTab to false
          end try
          if isCreatedTab then
            set URL of tab id tabId of w to "${url}"
            try
              set index of w to 1
            end try
            activate
            return tabId
          end if
        end repeat
      end repeat
      error "The new tab wasn't found."
    end tell
  `;
}

export function getChromiumTabUrlScript(bundleId: string, tabId: string): string {
  return `
    if application id "${bundleId}" is not running then return "${BROWSER_NOT_RUNNING_MARKER}"
    tell application id "${bundleId}"
      try
        repeat with w in (get windows)
          try
            return URL of (tab id "${tabId}" of w)
          end try
        end repeat
      end try
      return ""
    end tell
  `;
}

/**
 * Arc, Dia and Ardia use a nested `tell window i` form to read the active tab of
 * every window. Only the active tab is read, never `tabs of window`: a user
 * can easily have a stale `meet.google.com/xxx-xxxx-xxx` tab open from an
 * earlier call, and enumerating tabs would return that old link instead of
 * the one just created.
 *
 * A window whose active tab can't be read is recorded with
 * {@link UNSCRIPTABLE_WINDOW_MARKER} rather than silently dropped, so callers
 * can tell "no meeting yet" apart from "couldn't read this window". Both the
 * error case and an empty/`missing value` URL use the marker, which keeps the
 * returned entry count equal to the window count Arc reported.
 *
 * This is a routine, transient state — not a Little Arc signature. Observed
 * live on Arc: `URL of active tab` raises `-1728` for a perfectly normal,
 * visible window (right after a tab opens, or when the active tab isn't a web
 * page) and returns a URL again milliseconds later. Callers must keep polling
 * rather than treating the marker as fatal.
 */
export function getArcFamilyTabsScript(appName: string): string {
  return `
    tell application "${appName}"
      set candidateList to {}
      set windowCount to count of windows
      repeat with i from 1 to windowCount
        try
          tell window i
            set candidateURL to URL of active tab
          end tell
          if candidateURL is missing value or candidateURL is "" then
            error "no readable URL"
          end if
          set end of candidateList to candidateURL
        on error
          set end of candidateList to "${UNSCRIPTABLE_WINDOW_MARKER}"
        end try
      end repeat
      set AppleScript's text item delimiters to (ASCII character 31)
      set candidateString to candidateList as string
      set AppleScript's text item delimiters to ""
      return candidateString
    end tell
  `;
}

/**
 * Counts actual on-screen windows for a process via System Events, bypassing
 * the app's own (possibly incomplete) AppleScript dictionary. Used to detect
 * windows — like Little Arc — that exist but aren't enumerated by
 * {@link getArcFamilyTabsScript}.
 */
export function getSystemEventsWindowCountScript(processName: string): string {
  return `
    tell application "System Events"
      if not (exists process "${processName}") then return "0"
      return (count of windows of process "${processName}") as string
    end tell
  `;
}

/**
 * Lists the window titles of a running app via System Events, addressed by
 * bundle identifier. Returns an empty string when the app isn't running yet.
 *
 * Safari web apps all run under the same generic process name ("Web App"),
 * and System Events turns a process taken out of a `whose` result (`item 1 of
 * (every process whose ...)`) back into a by-name reference — which resolves
 * to whichever "Web App" process comes first, e.g. a Google Chat web app
 * instead of Meet. The titles are therefore read in the same query as the
 * bundle identifier filter, so the process is never re-resolved by name.
 */
export function getWindowTitlesScript(bundleId: string): string {
  return `
    tell application "System Events"
      set titleList to {}
      set titlesPerProcess to name of every window of (every process whose bundle identifier is "${bundleId}")
      repeat with processTitles in titlesPerProcess
        repeat with windowTitle in processTitles
          if contents of windowTitle is not missing value then set end of titleList to (contents of windowTitle)
        end repeat
      end repeat
      set AppleScript's text item delimiters to (ASCII character 31)
      set titleString to titleList as string
      set AppleScript's text item delimiters to ""
      return titleString
    end tell
  `;
}

/**
 * Firefox-family browsers have little to no AppleScript support, so this
 * focuses the browser and drives the address bar with keystrokes:
 * 1. Focus the browser.
 * 2. `cmd + l` to select the address bar.
 * 3. `cmd + c` to copy its contents.
 * 4. `Escape` to release address bar focus.
 *
 * The copied value is read back via Raycast's Clipboard API by the caller,
 * not inside this script, so the caller can save/restore the user's
 * original clipboard contents around the whole polling loop.
 */
export function getFocusAddressBarScript(appName: string): string {
  return `
    tell application "${appName}"
      activate
    end tell

    delay 0.2

    tell application "System Events"
      keystroke "l" using {command down}
      delay 0.15
      keystroke "c" using {command down}
      delay 0.2
      key code 53
    end tell
  `;
}

/**
 * Identifies the frontmost application via System Events rather than
 * scanning `lsappinfo metainfo` output, which can surface a background
 * helper process or an Electron app whose bundle path merely contains a
 * supported browser's name.
 */
export const getOpenedBrowserScript = `
    tell application "System Events"
      set frontApp to name of first application process whose frontmost is true
    end tell
    return frontApp
`;

export function getSwitchToPreviousAppScript(): string {
  return `
    tell application "System Events"
      keystroke tab using {command down}
    end tell
  `;
}
