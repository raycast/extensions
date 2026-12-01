import { BrowserExtension, environment } from "@raycast/api";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export interface ActiveBrowserMediaTab {
  browserName: string;
  url: string;
  title?: string;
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

async function runAppleScript(script: string): Promise<{ ok: boolean; stdout: string; stderr: string }> {
  try {
    const { stdout, stderr } = await execFileAsync("/usr/bin/osascript", ["-e", script], { timeout: 2000 });
    return { ok: true, stdout: stdout.trim(), stderr: stderr.trim() };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, stdout: "", stderr: msg };
  }
}

/**
 * Returns running supported browsers ordered with the frontmost / most recently active browser FIRST!
 */
async function listRunningBrowsersOrdered(): Promise<string[]> {
  const res = await runAppleScript(`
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

  // Put frontmost browser first if user invoked a global hotkey directly while inside the browser!
  running.sort((a, b) => (a === frontProc ? -1 : b === frontProc ? 1 : 0));
  return running;
}

async function tryExtractTabFromBrowser(appName: string): Promise<ActiveBrowserMediaTab | undefined> {
  if (appName === "Safari") {
    const urlRes = await runAppleScript(
      `tell application "Safari" to if (count of windows) > 0 then return URL of current tab of front window`
    );
    const url = urlRes.stdout;
    if (!url || !/^https?:\/\//i.test(url)) return undefined;

    const titleRes = await runAppleScript(
      `tell application "Safari" to if (count of windows) > 0 then return name of current tab of front window`
    );
    const jsRes = await runAppleScript(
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
      title: titleRes.stdout || undefined,
      currentTimeSeconds: sec > 0 ? sec : undefined,
      directMediaSrc: directSrc,
      appleEventsJsEnabled: jsRes.ok,
    };
  }

  // Chromium + Dia / Arc family: try `URL of active tab of front window` first, then `URL of current tab of front window`
  let urlRes = await runAppleScript(
    `tell application "${appName}" to if (count of windows) > 0 then return URL of active tab of front window`
  );
  if (!urlRes.ok || !urlRes.stdout) {
    urlRes = await runAppleScript(
      `tell application "${appName}" to if (count of windows) > 0 then return URL of current tab of front window`
    );
  }

  const url = urlRes.stdout;
  if (!url || !/^https?:\/\//i.test(url)) return undefined;

  const titleRes = await runAppleScript(
    `tell application "${appName}" to if (count of windows) > 0 then return title of active tab of front window`
  );
  const jsRes = await runAppleScript(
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
    title: titleRes.stdout || undefined,
    currentTimeSeconds: sec > 0 ? sec : undefined,
    directMediaSrc: directSrc,
    appleEventsJsEnabled: jsRes.ok,
  };
}

/**
 * Pauses the `<video>` element ONLY in the chosen browser tab after TV handoff succeeds.
 */
export async function pauseBrowserTab(tab: ActiveBrowserMediaTab): Promise<void> {
  if (!tab.appleEventsJsEnabled || tab.browserName === "Browser Extension") {
    return;
  }
  if (tab.browserName === "Safari") {
    await runAppleScript(
      `tell application "Safari" to if (count of windows) > 0 then do JavaScript "${JS_SNIPPET_PAUSE_VIDEO}" in current tab of front window`
    );
    return;
  }
  await runAppleScript(
    `tell application "${tab.browserName}" to if (count of windows) > 0 then execute active tab of front window javascript "${JS_SNIPPET_PAUSE_VIDEO}"`
  );
}

/**
 * Extracts the active browser tab URL + live `<video>.currentTime` (read-only) across Dia, Arc, Brave,
 * Chrome, Edge, Vivaldi, Safari, and Raycast Browser Extension (Firefox / Zen / Dia fallback).
 * Prioritizes tabs actively playing media (YouTube, Netflix, Prime, Disney+, Twitch, Spotify) if multiple browsers are open!
 */
export async function getActiveBrowserMediaTab(): Promise<ActiveBrowserMediaTab> {
  // 1. Check Raycast BrowserExtension API if installed (works on Dia, Firefox, Zen, Chrome, Brave, Arc!)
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

  // 2. Check all running macOS browsers in frontmost order, preferring streaming/video URLs first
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
    // Prefer a tab with a playing video or known streaming site if multiple browsers are open simultaneously!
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
