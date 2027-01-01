/**
 * Which page is in front. A tab is read only while a browser is the app in front, and from that browser: a tab open
 * behind another app, or in another browser, is never what the person is looking at.
 */

import { CauteError } from "./http";
import { isAddress } from "./save";

export interface Page {
  url: string;
  title?: string;
}

export interface Tab extends Page {
  active: boolean;
}

/** Browsers that can be asked for their own front tab. */
const ASKED: Record<string, string> = {
  "com.apple.Safari": "set t to current tab of front window\nreturn (URL of t) & linefeed & (name of t)",
};
for (const app of [
  "com.google.Chrome",
  "com.brave.Browser",
  "com.microsoft.edgemac",
  "com.vivaldi.Vivaldi",
  "company.thebrowser.Browser",
]) {
  ASKED[app] = "set t to active tab of front window\nreturn (URL of t) & linefeed & (title of t)";
}

/** Browsers that can't be asked, where Raycast's browser extension is the only way to know. */
const EXTENSION_ONLY = new Set([
  "org.mozilla.firefox",
  "org.mozilla.firefoxdeveloperedition",
  "app.zen-browser.zen",
  "com.operasoftware.Opera",
  "company.thebrowser.dia",
]);

export interface Ways {
  ask(script: string): Promise<string>;
  tabs(): Promise<Tab[]>;
}

/** macOS's answer when the person hasn't let Raycast ask this browser. Anything else is a browser with no page open. */
const REFUSED = /-1743|not authori[sz]ed/i;

/** The page in the browser in front, or null rather than a guess. Throws only when macOS refuses to let it be asked. */
export async function pageIn(app: string, ways: Ways): Promise<Page | null> {
  const script = ASKED[app];
  if (script) {
    const said = await ways.ask(`tell application id "${app}"\n${script}\nend tell`).catch((error: unknown) => {
      if (!REFUSED.test(String(error))) return "";
      throw new CauteError(
        "macOS isn't letting Raycast see this browser. Allow it in System Settings, Privacy & Security, Automation.",
      );
    });
    const [url, ...title] = said.split("\n");
    return isAddress(url.trim()) ? { url: url.trim(), title: title.join(" ").trim() || undefined } : null;
  }
  if (!EXTENSION_ONLY.has(app)) return null;
  const active = (await ways.tabs().catch(() => [])).filter((t) => t.active);
  return active.length === 1 && isAddress(active[0].url) ? { url: active[0].url, title: active[0].title } : null;
}
