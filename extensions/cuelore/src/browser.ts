import { BrowserExtension, environment } from "@raycast/api";
import { runAppleScript } from "@raycast/utils";

const scripts: Record<string, string> = {
  Safari: 'tell application "Safari" to return {URL, name} of front document',
  "Google Chrome": 'tell application "Google Chrome" to return {URL, title} of active tab of front window',
  Arc: 'tell application "Arc" to return {URL, title} of active tab of front window',
  "Microsoft Edge": 'tell application "Microsoft Edge" to return {URL, title} of active tab of front window',
  "Brave Browser": 'tell application "Brave Browser" to return {URL, title} of active tab of front window',
};

/** The page open in the frontmost browser: through Raycast's browser extension, or AppleScript. */
export async function currentTab(): Promise<{ url: string; title?: string } | null> {
  if (environment.canAccess(BrowserExtension)) {
    try {
      const tab = (await BrowserExtension.getTabs()).find((t) => t.active);
      if (tab?.url) return { url: tab.url, title: tab.title };
    } catch {
      // Not installed or no browser open: try AppleScript.
    }
  }

  const front = await runAppleScript(
    'tell application "System Events" to return name of first application process whose frontmost is true',
  ).catch(() => "");
  const order = [front, ...Object.keys(scripts)].filter((name, i, all) => scripts[name] && all.indexOf(name) === i);
  for (const app of order) {
    try {
      const running = await runAppleScript(`return application "${app}" is running`);
      if (running !== "true") continue;
      const [url, title] = (await runAppleScript(scripts[app])).split(", ");
      if (url?.startsWith("http")) return { url, title };
    } catch {
      continue;
    }
  }
  return null;
}
