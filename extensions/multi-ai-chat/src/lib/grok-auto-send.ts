import { execFile } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { type AutomationRunner, runTabAutomation } from "./tab-automation.js";

const execFileAsync = promisify(execFile);

// Chromium browsers whose AppleScript dictionary can run JavaScript in a tab.
const SUPPORTED_BROWSERS = new Set([
  "com.google.Chrome",
  "com.vivaldi.Vivaldi",
  "com.brave.Browser",
  "com.microsoft.edgemac",
]);

const ORIGIN = "https://grok.com";
const TIMEOUT_MS = 20_000;
const POLL_INTERVAL_MS = 750;

interface GrokRequest {
  service: { id: string };
  url: string;
}

type BrowserResolver = () => Promise<string>;

type GrokSender = (
  openedRequests: GrokRequest[],
) => Promise<string | undefined>;

const isGrok = (request: GrokRequest) => request.service.id === "grok";

export function findSupportedBrowser(
  browserBundleId: string,
): string | undefined {
  const id = browserBundleId.toLowerCase();
  return [...SUPPORTED_BROWSERS].find(
    (browser) => browser.toLowerCase() === id,
  );
}

/**
 * Call before opening tabs: records the tabs that already exist so the
 * returned sender only touches Grok tabs opened afterwards. The sender clicks
 * Send in Grok's "Send this message?" link confirmation, only in dialogs that
 * show exactly the prompt this extension opened, and returns a warning when
 * some opened Grok tabs could not be confirmed.
 */
export async function startGrokAutoSend(
  requests: GrokRequest[],
  browserBundleId: string,
  runScript: AutomationRunner = runTabAutomation,
  timeoutMs = TIMEOUT_MS,
  resolveDefaultBrowser: BrowserResolver = readDefaultBrowser,
): Promise<GrokSender> {
  if (!requests.some(isGrok)) return async () => undefined;
  // An empty preference means the system default browser.
  const browser = findSupportedBrowser(
    browserBundleId || (await resolveDefaultBrowser().catch(() => "")),
  );
  // Warnings only matter if a Grok tab actually opened.
  const warnIfOpened =
    (warning: string): GrokSender =>
    async (opened) =>
      opened.some(isGrok) ? warning : undefined;
  if (!browser) {
    return warnIfOpened(
      "Grok auto-send needs Chrome, Vivaldi, Brave, or Edge as the browser.",
    );
  }

  let existingTabIds: string[];
  try {
    existingTabIds = (
      await runScript(browser, "", {
        origin: ORIGIN,
        skip: [],
        claimed: [],
        claimsLeft: 0,
      })
    ).tabIds;
  } catch (error) {
    return warnIfOpened(automationFailure(error));
  }

  return async (openedRequests) => {
    const grokRequests = openedRequests.filter(isGrok);
    if (grokRequests.length === 0) return undefined;
    const prompt = new URL(grokRequests[0].url).searchParams.get("q") ?? "";
    const pageScript = buildPageScript(prompt);
    const deadline = Date.now() + timeoutMs;
    // A tab counts once it confirms, so each opened tab is sent at most once.
    const sentTabs = new Set<string>();

    try {
      for (;;) {
        const { statuses } = await runScript(browser, pageScript, {
          origin: ORIGIN,
          skip: existingTabIds,
          claimed: [...sentTabs],
          claimsLeft: grokRequests.length - sentTabs.size,
        });
        for (const [tabId, status] of Object.entries(statuses)) {
          if (status === "sent") sentTabs.add(tabId);
        }
        if (sentTabs.size >= grokRequests.length) break;
        if (Date.now() >= deadline) break;
        await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
      }
    } catch (error) {
      return automationFailure(error);
    }

    return sentTabs.size >= grokRequests.length
      ? undefined
      : `Grok auto-send confirmed ${sentTabs.size}/${grokRequests.length} tabs; send the rest manually.`;
  };
}

function automationFailure(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return `Grok auto-send failed: ${message}`;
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
