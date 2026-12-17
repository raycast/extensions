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
const POLL_INTERVAL_MS = 750;

// Runs pageScript in every grok.com tab and returns how many tabs clicked Send.
const AUTOMATION_SCRIPT = `
function run(argv) {
  const app = Application(argv[0]);
  let sent = 0;
  for (const win of app.windows()) {
    for (const tab of win.tabs()) {
      if (!/^https:\\/\\/grok\\.com\\//.test(tab.url())) continue;
      if (tab.execute({ javascript: argv[1] }) === "sent") sent++;
    }
  }
  return String(sent);
}
`;

interface GrokRequest {
  service: { id: string };
  url: string;
}

type BrowserResolver = () => Promise<string>;

type ScriptRunner = (
  browserBundleId: string,
  pageScript: string,
) => Promise<number>;

export function findSupportedBrowser(
  browserBundleId: string,
): string | undefined {
  const id = browserBundleId.toLowerCase();
  return [...SUPPORTED_BROWSERS].find(
    (browser) => browser.toLowerCase() === id,
  );
}

/**
 * Clicks Send in Grok's "Send this message?" link confirmation, only in dialogs
 * that show exactly the prompt this extension opened. Returns a warning when
 * some opened Grok tabs could not be confirmed.
 */
export async function autoSendGrokPrompts(
  requests: GrokRequest[],
  browserBundleId: string,
  runScript: ScriptRunner = runAutomationScript,
  timeoutMs = TIMEOUT_MS,
  resolveDefaultBrowser: BrowserResolver = readDefaultBrowser,
): Promise<string | undefined> {
  const grokRequests = requests.filter(
    (request) => request.service.id === "grok",
  );
  if (grokRequests.length === 0) return undefined;
  // An empty preference means the system default browser.
  const browser = findSupportedBrowser(
    browserBundleId || (await resolveDefaultBrowser().catch(() => "")),
  );
  if (!browser) {
    return "Grok auto-send needs Chrome, Vivaldi, Brave, or Edge as the browser.";
  }

  const prompt = new URL(grokRequests[0].url).searchParams.get("q") ?? "";
  const pageScript = buildPageScript(prompt);
  const deadline = Date.now() + timeoutMs;
  let sent = 0;

  try {
    while (sent < grokRequests.length) {
      sent += await runScript(browser, pageScript);
      if (sent >= grokRequests.length || Date.now() >= deadline) break;
      await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return `Grok auto-send failed: ${message}`;
  }

  return sent >= grokRequests.length
    ? undefined
    : `Grok auto-send confirmed ${sent}/${grokRequests.length} tabs; send the rest manually.`;
}

export function buildPageScript(prompt: string): string {
  return `(() => {
  const normalize = (text) => text.replace(/\\r\\n?/g, "\\n").trim();
  const expected = normalize(${JSON.stringify(prompt)});
  for (const dialog of document.querySelectorAll('[role="dialog"], [role="alertdialog"]')) {
    if (dialog.dataset.multiAiChatSent) continue;
    const showsPrompt = [...dialog.querySelectorAll("div")].some(
      (element) => element.childElementCount === 0 && normalize(element.textContent ?? "") === expected,
    );
    const buttons = dialog.querySelectorAll("button");
    if (!showsPrompt || buttons.length === 0) continue;
    dialog.dataset.multiAiChatSent = "true";
    // Grok renders Cancel then Send; the label is localized, so use position.
    buttons[buttons.length - 1].click();
    return "sent";
  }
  return "";
})()`;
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

async function runAutomationScript(
  browserBundleId: string,
  pageScript: string,
): Promise<number> {
  const { stdout } = await execFileAsync(
    "/usr/bin/osascript",
    ["-l", "JavaScript", "-e", AUTOMATION_SCRIPT, browserBundleId, pageScript],
    { timeout: TIMEOUT_MS },
  );
  return Number.parseInt(stdout.trim(), 10) || 0;
}
