import { BrowserExtension, environment } from "@raycast/api";
import { runAppleScript } from "@raycast/utils";

export interface ActiveBrowserMediaTab {
  browserName: string;
  url: string;
  title?: string;
  windowId?: number;
  tabIndex?: number;
  currentTimeSeconds?: number;
  directMediaSrc?: string;
  appleEventsJsEnabled: boolean;
}

const SUPPORTED_CHROMIUM_BROWSERS = [
  "Dia",
  "Arc",
  "Brave Browser",
  "Google Chrome",
  "Microsoft Edge",
  "Vivaldi",
  "Opera",
  "Chromium",
];

// Strictly read-only inspection snippet so scanning multiple open browsers never pauses unchosen tabs
const JS_SNIPPET_READ_VIDEO = `(function(){try{var v=document.querySelector('video');if(!v)return JSON.stringify({t:0,src:''});var t=Math.floor(v.currentTime||0);var s=(v.currentSrc&&/^https?:\\/\\//i.test(v.currentSrc))?v.currentSrc:'';return JSON.stringify({t:t,src:s});}catch(e){return JSON.stringify({t:0,src:''});}})()`;

const JS_SNIPPET_PAUSE_VIDEO = `(function(){try{var v=document.querySelector('video');if(v&&!v.paused){v.pause();return 'paused';}return 'idle';}catch(e){return 'err';}})()`;

async function execAppleScriptSafe(script: string, args: string[] = []): Promise<{ ok: boolean; stdout: string }> {
  try {
    const out = await runAppleScript(script, args, { timeout: 2000 });
    return { ok: true, stdout: out.trim() };
  } catch {
    return { ok: false, stdout: "" };
  }
}

/**
 * Returns running supported browsers ordered with the frontmost / most recently active browser FIRST!
 */
async function listRunningBrowsersOrdered(): Promise<string[]> {
  const res = await execAppleScriptSafe(`
    tell application "System Events"
      set frontProc to ""
      try
        set frontProc to name of first application process whose frontmost is true
      end try
      set visProcs to name of every application process whose visible is true
    end tell
    return frontProc & "||" & (visProcs as text)
  `);
  if (!res.ok || !res.stdout) {
    return [...SUPPORTED_CHROMIUM_BROWSERS, "Safari"];
  }

  const [frontProc, visRaw] = res.stdout.split("||");
  const allCandidates = [...SUPPORTED_CHROMIUM_BROWSERS, "Safari"];
  const running = allCandidates.filter((b) => visRaw?.includes(b) || frontProc === b);

  running.sort((a, b) => (a === frontProc ? -1 : b === frontProc ? 1 : 0));
  return running;
}

async function tryExtractTabFromBrowser(appName: string): Promise<ActiveBrowserMediaTab | undefined> {
  if (appName === "Safari") {
    const metaRes = await execAppleScriptSafe(`
      tell application "Safari"
        if (count of windows) is 0 then return ""
        set w to front window
        set t to current tab of w
        return (id of w as text) & "||" & (index of t as text) & "||" & (URL of t as text) & "||" & (name of t as text)
      end tell
    `);
    if (!metaRes.ok || !metaRes.stdout) return undefined;
    const [winIdStr, tabIdxStr, url, title] = metaRes.stdout.split("||");
    if (!url || !/^https?:\/\//i.test(url)) return undefined;

    const jsRes = await execAppleScriptSafe(
      `tell application "Safari" to do JavaScript "${JS_SNIPPET_READ_VIDEO}" in current tab of front window`
    );

    let sec = 0;
    let directSrc: string | undefined;
    if (jsRes.ok && jsRes.stdout) {
      try {
        const parsed = JSON.parse(jsRes.stdout) as { t?: number; src?: string };
        sec = parsed.t ?? 0;
        directSrc = parsed.src || undefined;
      } catch {
        // Ignore
      }
    }

    return {
      browserName: "Safari",
      url,
      title: title || undefined,
      windowId: parseInt(winIdStr, 10) || undefined,
      tabIndex: parseInt(tabIdxStr, 10) || undefined,
      currentTimeSeconds: sec > 0 ? sec : undefined,
      directMediaSrc: directSrc,
      appleEventsJsEnabled: jsRes.ok,
    };
  }

  // Chromium + Dia / Arc family
  let metaRes = await execAppleScriptSafe(`
    tell application "${appName}"
      if (count of windows) is 0 then return ""
      set w to front window
      set winId to ""
      try
        set winId to (id of w as text)
      end try
      set tabIdx to ""
      try
        set tabIdx to (active tab index of w as text)
      end try
      set t to active tab of w
      return winId & "||" & tabIdx & "||" & (URL of t as text) & "||" & (title of t as text)
    end tell
  `);

  if (!metaRes.ok || !metaRes.stdout) {
    metaRes = await execAppleScriptSafe(`
      tell application "${appName}"
        if (count of windows) is 0 then return ""
        set w to front window
        set t to current tab of w
        return "||" & "||" & (URL of t as text) & "||" & (title of t as text)
      end tell
    `);
  }

  if (!metaRes.ok || !metaRes.stdout) return undefined;
  const [winIdStr, tabIdxStr, url, title] = metaRes.stdout.split("||");
  if (!url || !/^https?:\/\//i.test(url)) return undefined;

  const jsRes = await execAppleScriptSafe(
    `tell application "${appName}" to execute active tab of front window javascript "${JS_SNIPPET_READ_VIDEO}"`
  );

  let sec = 0;
  let directSrc: string | undefined;
  if (jsRes.ok && jsRes.stdout) {
    try {
      const parsed = JSON.parse(jsRes.stdout) as { t?: number; src?: string };
      sec = parsed.t ?? 0;
      directSrc = parsed.src || undefined;
    } catch {
      // Ignore
    }
  }

  return {
    browserName: appName,
    url,
    title: title || undefined,
    windowId: parseInt(winIdStr, 10) || undefined,
    tabIndex: parseInt(tabIdxStr, 10) || undefined,
    currentTimeSeconds: sec > 0 ? sec : undefined,
    directMediaSrc: directSrc,
    appleEventsJsEnabled: jsRes.ok,
  };
}

/**
 * Pauses the `<video>` element ONLY in the exact captured browser tab (matching window ID, tab index, and URL)
 * so switching tabs while the TV connects can never pause an unrelated tab.
 */
export async function pauseBrowserTab(tab: ActiveBrowserMediaTab): Promise<void> {
  if (!tab.appleEventsJsEnabled || tab.browserName === "Browser Extension") {
    return;
  }

  const args = [String(tab.windowId ?? 0), String(tab.tabIndex ?? 0), tab.url];

  if (tab.browserName === "Safari") {
    await execAppleScriptSafe(
      `
      on run argv
        set winId to (item 1 of argv) as integer
        set tabIdx to (item 2 of argv) as integer
        set expectedUrl to item 3 of argv
        tell application "Safari"
          if winId > 0 and tabIdx > 0 then
            try
              set targetWin to first window whose id is winId
              set targetTab to tab tabIdx of targetWin
              if (URL of targetTab as text) is expectedUrl then
                do JavaScript "${JS_SNIPPET_PAUSE_VIDEO}" in targetTab
                return "ok"
              end if
            end try
          end if
          repeat with w in windows
            repeat with t in tabs of w
              if (URL of t as text) is expectedUrl then
                do JavaScript "${JS_SNIPPET_PAUSE_VIDEO}" in t
                return "ok"
              end if
            end repeat
          end repeat
        end tell
        return "noop"
      end run
      `,
      args
    );
    return;
  }

  await execAppleScriptSafe(
    `
    on run argv
      set winId to (item 1 of argv) as integer
      set tabIdx to (item 2 of argv) as integer
      set expectedUrl to item 3 of argv
      tell application "${tab.browserName}"
        if winId > 0 and tabIdx > 0 then
          try
            set targetWin to first window whose id is winId
            set targetTab to tab tabIdx of targetWin
            if (URL of targetTab as text) is expectedUrl then
              execute targetTab javascript "${JS_SNIPPET_PAUSE_VIDEO}"
              return "ok"
            end if
          end try
        end if
        try
          repeat with w in windows
            repeat with t in tabs of w
              if (URL of t as text) is expectedUrl then
                execute t javascript "${JS_SNIPPET_PAUSE_VIDEO}"
                return "ok"
              end if
            end repeat
          end repeat
        end try
        if (count of windows) > 0 then
          try
            set activeT to active tab of front window
            if (URL of activeT as text) is expectedUrl then
              execute activeT javascript "${JS_SNIPPET_PAUSE_VIDEO}"
              return "ok"
            end if
          end try
        end if
      end tell
      return "noop"
    end run
    `,
    args
  );
}

/**
 * Extracts the active browser tab URL + live `<video>.currentTime` (read-only) across Dia, Arc, Brave,
 * Chrome, Edge, Vivaldi, Safari, and Raycast Browser Extension (Firefox / Zen / Dia fallback).
 * Prioritizes tabs actively playing media (YouTube, Netflix, Prime, Disney+, Twitch, Spotify) if multiple browsers are open!
 */
export async function getActiveBrowserMediaTab(): Promise<ActiveBrowserMediaTab> {
  let extensionFallbackTab: ActiveBrowserMediaTab | undefined;
  if (environment.canAccess(BrowserExtension)) {
    try {
      const tabs = await BrowserExtension.getTabs();
      const httpTabs = tabs.filter((t) => /^https?:\/\//i.test(t.url));
      const active = httpTabs.find((t) => t.active) ?? httpTabs[0];
      if (active?.url) {
        extensionFallbackTab = {
          browserName: "Browser Extension",
          url: active.url,
          title: active.title,
          appleEventsJsEnabled: false,
        };
      }
    } catch {
      // Raycast Browser Extension not installed; proceed with AppleScript
    }
  }

  const runningBrowsers = await listRunningBrowsersOrdered();
  const discoveredTabs: ActiveBrowserMediaTab[] = [];

  for (const browser of runningBrowsers) {
    const tab = await tryExtractTabFromBrowser(browser);
    if (tab) {
      discoveredTabs.push(tab);
    }
  }

  if (discoveredTabs.length > 0) {
    const isMediaSite = (u: string) =>
      /youtube\.com|youtu\.be|netflix\.com|primevideo\.com|disneyplus\.com|hotstar\.com|jiocinema\.com|twitch\.tv|spotify\.com|plex\.tv|\.mp4|\.m3u8/i.test(
        u
      );
    const best =
      discoveredTabs.find((t) => (t.currentTimeSeconds ?? 0) > 0) ??
      discoveredTabs.find((t) => isMediaSite(t.url)) ??
      discoveredTabs[0];
    return best;
  }

  if (extensionFallbackTab) {
    return extensionFallbackTab;
  }

  throw new Error(
    "No active http(s) tab found in Dia, Brave, Chrome, Arc, or Safari. Make sure a browser window is open (or install the Raycast Browser Extension for Dia/Firefox)."
  );
}
