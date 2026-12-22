import { execFile } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

// Chromium browsers whose AppleScript dictionary can run JavaScript in a tab.
const SUPPORTED_BROWSERS = new Set([
  "com.google.Chrome",
  "com.vivaldi.Vivaldi",
  "com.brave.Browser",
  "com.microsoft.edgemac",
]);

const TIMEOUT_MS = 20_000;

// Lists every tab id and, given a page script, runs it in tabs on the given
// origin that aren't skipped (tabs that existed before the run). Tabs this run
// already claimed are always polled; other tabs only while claims remain, so
// no more tabs are handled than the run opened. AppleScript, not JXA, because
// only AppleScript can time out a single tab: a tab that is still navigating
// can leave `execute` hanging for two minutes, so such a tab is retried on
// the next poll instead. Tab ids stay strings throughout. Output: a line of
// comma-separated tab ids, then one "id<TAB>status" line per answering tab.
const automationScript = (browserBundleId: string) => `
on run argv
  set {pageScript, origin, skipIds, claimedIds, claimsLeft} to {item 1 of argv, item 2 of argv, paragraphs of item 3 of argv, paragraphs of item 4 of argv, (item 5 of argv) as integer}
  set tabIds to {}
  set statusLines to {}
  tell application id ${JSON.stringify(browserBundleId)}
    repeat with aWindow in windows
      repeat with aTab in tabs of aWindow
        -- A tab can close mid-scan; skip it instead of failing the whole poll.
        try
          set tabId to (id of aTab) as text
          set end of tabIds to tabId
          set isClaimed to claimedIds contains tabId
          if pageScript is not "" and skipIds does not contain tabId and (isClaimed or claimsLeft > 0) and (URL of aTab) starts with (origin & "/") then
            try
              with timeout of 3 seconds
                set tabStatus to execute aTab javascript pageScript
              end timeout
            on error errorMessage number errorNumber
              if errorNumber is -1712 then error number -128
              -- The tab still answers, so the browser refused to run JavaScript.
              get URL of aTab
              error "denied:" & errorMessage
            end try
            if tabStatus is not missing value and (tabStatus as text) is not "" then
              set end of statusLines to tabId & (character id 9) & (tabStatus as text)
              if not isClaimed then set claimsLeft to claimsLeft - 1
            end if
          end if
        on error errorMessage
          if errorMessage starts with "denied:" then error (text 8 thru -1 of errorMessage)
        end try
      end repeat
    end repeat
  end tell
  set AppleScript's text item delimiters to ","
  set output to tabIds as text
  set AppleScript's text item delimiters to linefeed
  if statusLines is not {} then set output to output & linefeed & (statusLines as text)
  return output
end run
`;

export interface TabSelection {
  /** Only tabs whose URL starts with this origin run the page script. */
  origin: string;
  skip: string[];
  claimed: string[];
  claimsLeft: number;
}

export type AutomationRunner = (
  browserBundleId: string,
  pageScript: string,
  selection: TabSelection,
) => Promise<{ tabIds: string[]; statuses: Record<string, string> }>;

export async function runTabAutomation(
  browserBundleId: string,
  pageScript: string,
  selection: TabSelection,
): ReturnType<AutomationRunner> {
  // Loaded lazily so tests can import this module without Raycast.
  const { runAppleScript } = await import("@raycast/utils");
  try {
    const stdout = await runAppleScript(
      automationScript(browserBundleId),
      [
        pageScript,
        selection.origin,
        selection.skip.join("\n"),
        selection.claimed.join("\n"),
        String(selection.claimsLeft),
      ],
      { timeout: TIMEOUT_MS },
    );
    const [ids = "", ...statusLines] = stdout.trim().split("\n");
    return {
      tabIds: ids ? ids.split(",") : [],
      statuses: Object.fromEntries(
        statusLines.map((line) => line.split("\t", 2)),
      ),
    };
  } catch (error) {
    // Report only the script's own error, never the arguments, which hold the prompt.
    const stderr = (error as { stderr?: string }).stderr?.trim();
    throw new Error(stderr || "browser automation did not respond");
  }
}

export function findSupportedBrowser(
  browserBundleId: string,
): string | undefined {
  const id = browserBundleId.toLowerCase();
  return [...SUPPORTED_BROWSERS].find(
    (browser) => browser.toLowerCase() === id,
  );
}

export async function readDefaultBrowser(): Promise<string> {
  const plist = join(
    homedir(),
    "Library/Preferences/com.apple.LaunchServices/com.apple.launchservices.secure.plist",
  );
  const { stdout } = await execFileAsync("/usr/bin/plutil", [
    "-convert",
    "json",
    "-o",
    "-",
    plist,
  ]);
  const handlers: { LSHandlerURLScheme?: string; LSHandlerRoleAll?: string }[] =
    JSON.parse(stdout).LSHandlers ?? [];
  return (
    handlers.find((handler) => handler.LSHandlerURLScheme === "https")
      ?.LSHandlerRoleAll ?? ""
  );
}
