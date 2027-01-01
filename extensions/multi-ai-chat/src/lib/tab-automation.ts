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
  "com.ardia.browser",
]);

const TIMEOUT_MS = 20_000;

const ARDIA = "com.ardia.browser";
// Ardia's Command Line plugin links its CLI here (Settings › Plugins).
const ARDIA_CLI = join(homedir(), ".local/bin/ardia");
const ARDIA_TAB_TIMEOUT_MS = 5_000;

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
          if errorMessage starts with "denied:" then error ((text 8 thru -1 of errorMessage) as text)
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
  if (browserBundleId === ARDIA && pageScript) {
    return runArdiaAutomation(pageScript, selection);
  }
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

// Ardia's AppleScript `execute` evaluates the script as a string, which the
// Content Security Policy of ChatGPT, Gemini and Grok blocks, so Ardia runs
// page scripts through its DevTools via the ardia CLI. Same selection rules as
// automationScript.
async function runArdiaAutomation(
  pageScript: string,
  selection: TabSelection,
): ReturnType<AutomationRunner> {
  const tabs = await listArdiaTabs();
  const statuses: Record<string, string> = {};
  let claimsLeft = selection.claimsLeft;
  for (const { id, url } of tabs) {
    const isClaimed = selection.claimed.includes(id);
    if (
      selection.skip.includes(id) ||
      !(isClaimed || claimsLeft > 0) ||
      !url.startsWith(`${selection.origin}/`)
    ) {
      continue;
    }
    const status = await evaluateInArdiaTab(id, pageScript);
    if (status) {
      statuses[id] = status;
      if (!isClaimed) claimsLeft -= 1;
    }
  }
  return { tabIds: tabs.map(({ id }) => id), statuses };
}

async function listArdiaTabs(): Promise<{ id: string; url: string }[]> {
  const { runAppleScript } = await import("@raycast/utils");
  const stdout = await runAppleScript(
    `
    set tabLines to {}
    tell application id "${ARDIA}"
      repeat with aWindow in windows
        repeat with aTab in tabs of aWindow
          -- A tab can close mid-scan; skip it instead of failing the whole poll.
          try
            set end of tabLines to ((id of aTab) as text) & (character id 9) & (URL of aTab)
          end try
        end repeat
      end repeat
    end tell
    set AppleScript's text item delimiters to linefeed
    return tabLines as text
    `,
    { timeout: TIMEOUT_MS },
  );
  return stdout
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [id, url = ""] = line.split("\t", 2);
      return { id, url };
    });
}

/** The page script's string result, or "" when the tab didn't answer in time or closed. */
async function evaluateInArdiaTab(
  tabId: string,
  pageScript: string,
): Promise<string> {
  const call = execFileAsync(
    ARDIA_CLI,
    [
      "browse",
      "cdp",
      "Runtime.evaluate",
      "--target",
      tabId,
      "--params",
      "-",
      "--json",
    ],
    { timeout: ARDIA_TAB_TIMEOUT_MS },
  );
  // On stdin, so the prompt never shows up in the process list.
  call.child.stdin?.end(
    JSON.stringify({ expression: pageScript, returnByValue: true }),
  );
  let stdout: string;
  try {
    ({ stdout } = await call);
  } catch (error) {
    const failure = error as NodeJS.ErrnoException & {
      killed?: boolean;
      stdout?: string;
    };
    if (failure.code === "ENOENT") {
      throw new Error(
        "turn on Ardia's Command Line plugin in Ardia Settings › Plugins",
      );
    }
    // A navigating tab can stall; it's polled again next time.
    if (failure.killed) return "";
    const reply = parseArdiaReply(failure.stdout);
    if (reply?.code === "tab_not_found") return "";
    throw new Error(reply?.error || "Ardia's ardia command failed");
  }
  const value = parseArdiaReply(stdout)?.data?.result?.result?.value;
  return typeof value === "string" ? value : "";
}

function parseArdiaReply(stdout = ""):
  | {
      error?: string;
      code?: string;
      data?: { result?: { result?: { value?: unknown } } };
    }
  | undefined {
  try {
    return JSON.parse(stdout);
  } catch {
    return undefined;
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
