import { Clipboard } from "@raycast/api";
import { runAppleScript } from "@raycast/utils";
import { normalizeDomain } from "./domain";
import { DetectedContext } from "./types";

const BROWSER_URL_SCRIPT = `
set browserList to {"Google Chrome", "Arc", "Safari", "Brave Browser", "Microsoft Edge", "Vivaldi", "Orion", "Dia", "Comet", "Opera", "Google Chrome Canary"}
tell application "System Events"
  set frontApp to name of first application process whose frontmost is true
end tell

set targetApp to ""
if browserList contains frontApp then
  set targetApp to frontApp
else
  tell application "System Events"
    set runningApps to name of every application process whose background only is false
  end tell
  repeat with b in browserList
    if runningApps contains (b as text) then
      set targetApp to (b as text)
      exit repeat
    end if
  end repeat
end if

if targetApp is "" then return ""

try
  if targetApp is "Safari" or targetApp is "Orion" then
    tell application targetApp
      if (count of windows) > 0 then
        return targetApp & "||" & (URL of current tab of front window)
      end if
    end tell
  else if targetApp is "Arc" then
    tell application "Arc"
      if (count of windows) > 0 then
        return "Arc||" & (URL of active tab of front window)
      end if
    end tell
  else
    tell application targetApp
      if (count of windows) > 0 then
        return targetApp & "||" & (URL of active tab of front window)
      end if
    end tell
  end if
end try
return ""
`;

export async function getActiveBrowserContext(): Promise<DetectedContext | null> {
  try {
    const output = (await runAppleScript(BROWSER_URL_SCRIPT, [], { timeout: 1800 })).trim();
    if (!output || !output.includes("||")) return null;
    const [browserName, rawUrl] = output.split("||");
    if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) return null;
    const domain = normalizeDomain(rawUrl);
    if (!domain) return null;
    return {
      domain,
      source: "browser",
      browserName,
    };
  } catch {
    return null;
  }
}

export async function getClipboardContext(): Promise<DetectedContext | null> {
  try {
    const text = await Clipboard.readText();
    if (!text || text.length > 500) return null;
    const trimmed = text.trim();
    if (!trimmed) return null;
    const domain = normalizeDomain(trimmed);
    if (!domain) return null;
    return {
      domain,
      source: "clipboard",
    };
  } catch {
    return null;
  }
}

/**
 * Automatically detects a store domain from the active browser tab or clipboard.
 */
export async function detectShopContext(): Promise<DetectedContext | null> {
  const browser = await getActiveBrowserContext();
  if (browser) return browser;
  return getClipboardContext();
}
