import { BrowserExtension, environment } from "@raycast/api";
import { runAppleScript } from "@raycast/utils";

// Each script returns the URL and the title on two lines, so commas in titles stay intact.
const scripts: Record<string, string> = {
  Safari: 'tell application "Safari" to return (URL of front document) & linefeed & (name of front document)',
  "Google Chrome":
    'tell application "Google Chrome" to return (URL of active tab of front window) & linefeed & (title of active tab of front window)',
  Arc: 'tell application "Arc" to return (URL of active tab of front window) & linefeed & (title of active tab of front window)',
  "Microsoft Edge":
    'tell application "Microsoft Edge" to return (URL of active tab of front window) & linefeed & (title of active tab of front window)',
  "Brave Browser":
    'tell application "Brave Browser" to return (URL of active tab of front window) & linefeed & (title of active tab of front window)',
};

type Tab = { url: string; title?: string };

/** The page open in the front window of the frontmost browser. */
export async function currentTab(): Promise<Tab | null> {
  if (environment.canAccess(BrowserExtension)) {
    try {
      // `active` is per window: only trust it when exactly one window reports an active tab.
      const active = (await BrowserExtension.getTabs()).filter((t) => t.active && t.url);
      if (active.length === 1) return { url: active[0].url, title: active[0].title };
    } catch {
      // Not installed or no browser open: try AppleScript.
    }
  }

  const front = await runAppleScript(
    'tell application "System Events" to return name of first application process whose frontmost is true',
  ).catch(() => "");
  if (scripts[front]) return readTab(front);

  // No browser in front: only guess when exactly one supported browser is running.
  const running: string[] = [];
  for (const app of Object.keys(scripts)) {
    const isRunning = await runAppleScript(`return application "${app}" is running`).catch(() => "false");
    if (isRunning === "true") running.push(app);
  }
  if (running.length === 1) return readTab(running[0]);
  return null;
}

async function readTab(app: string): Promise<Tab | null> {
  try {
    const output = await runAppleScript(scripts[app]);
    const newline = output.indexOf("\n");
    const url = (newline === -1 ? output : output.slice(0, newline)).trim();
    const title = newline === -1 ? undefined : output.slice(newline + 1).trim() || undefined;
    return url.startsWith("http") ? { url, title } : null;
  } catch {
    return null;
  }
}
