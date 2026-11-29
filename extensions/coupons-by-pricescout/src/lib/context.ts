import { Clipboard } from "@raycast/api";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { normalizeDomain } from "./domain";
import { DetectedContext } from "./types";

const execFileAsync = promisify(execFile);

/**
 * Liest die aktive URL des zuletzt fokussierten Browsers auf macOS aus.
 * Bricht schnell und lautlos ab, falls kein Browser aktiv ist oder keine Berechtigung vorliegt.
 */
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
    const { stdout } = await execFileAsync("osascript", ["-e", BROWSER_URL_SCRIPT], {
      timeout: 1800,
    });
    const output = stdout.trim();
    if (!output || !output.includes("||")) return null;
    const [browserName, rawUrl] = output.split("||");
    if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) return null;
    const domain = normalizeDomain(rawUrl);
    if (!domain) return null;
    return {
      domain,
      url: rawUrl,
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
    const url = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${domain}`;
    return {
      domain,
      url,
      source: "clipboard",
    };
  } catch {
    return null;
  }
}

/**
 * Erkennt automatisch eine Shop-Domain aus dem aktiven Browser-Tab oder der Zwischenablage.
 */
export async function detectShopContext(): Promise<DetectedContext | null> {
  const browser = await getActiveBrowserContext();
  if (browser) return browser;
  return getClipboardContext();
}
