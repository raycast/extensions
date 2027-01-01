import { randomUUID } from "node:crypto";
import {
  type AutomationRunner,
  findSupportedBrowser,
  readDefaultBrowser,
  runTabAutomation,
} from "./tab-automation.js";

const ORIGIN = "https://grok.com";
const TIMEOUT_MS = 30_000;
const POLL_INTERVAL_MS = 750;

interface GrokRequest {
  service: { id: string };
  url: string;
}

type GrokTyper = (openedRequests: GrokRequest[]) => Promise<string | undefined>;

type PromptCopier = (prompt: string) => Promise<void>;

const isGrok = (request: GrokRequest) => request.service.id === "grok";

/**
 * Call before opening tabs: records the tabs that already exist so the
 * returned typer only touches Grok tabs opened afterwards. It types the prompt
 * into Grok's composer, and sends it when `send` is true. If any tab is left
 * without it, the prompt goes to the clipboard, with a warning to paste it.
 */
export async function startGrokTyping(
  requests: GrokRequest[],
  prompt: string,
  send: boolean,
  browserBundleId: string,
  runScript: AutomationRunner = runTabAutomation,
  timeoutMs = TIMEOUT_MS,
  resolveDefaultBrowser: () => Promise<string> = readDefaultBrowser,
  copyPrompt: PromptCopier = copyToClipboard,
): Promise<GrokTyper> {
  if (!requests.some(isGrok)) return async () => undefined;
  const fallBack = async (opened: GrokRequest[], reason: string) => {
    if (!opened.some(isGrok)) return undefined;
    try {
      await copyPrompt(prompt);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return `${reason} Copying it failed too (${message}); paste it in Grok yourself.`;
    }
    return `${reason} It was copied to the clipboard; paste it in Grok (⌘V).`;
  };
  // An empty preference means the system default browser.
  const browser = findSupportedBrowser(
    browserBundleId || (await resolveDefaultBrowser().catch(() => "")),
  );
  if (!browser) {
    return (opened) =>
      fallBack(
        opened,
        "Typing the prompt in Grok needs Chrome, Vivaldi, Brave, Ardia, or Edge.",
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
    return (opened) => fallBack(opened, automationFailure(error));
  }

  return async (openedRequests) => {
    const grokRequests = openedRequests.filter(isGrok);
    if (grokRequests.length === 0) return undefined;
    const deadline = Date.now() + timeoutMs;
    // The page never clicks after the deadline, and the last poll starts after
    // it, so a late click can't race the clipboard fallback.
    const pageScript = buildGrokTypingScript(
      prompt,
      grokRequests.map(({ url }) => url),
      send,
      randomUUID(),
      deadline,
    );
    const settledByTab = new Map<string, string>();
    const claimed = new Set<string>();

    try {
      for (;;) {
        const polledAt = Date.now();
        const { statuses } = await runScript(browser, pageScript, {
          origin: ORIGIN,
          skip: existingTabIds,
          claimed: [...claimed],
          claimsLeft: grokRequests.length - claimed.size,
        });
        for (const [tabId, status] of Object.entries(statuses)) {
          if (!status) continue;
          claimed.add(tabId);
          if (["sent", "typed", "failed"].includes(status)) {
            settledByTab.set(tabId, status);
          }
        }
        if (settledByTab.size >= grokRequests.length) break;
        if (polledAt >= deadline) break;
        await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
      }
    } catch (error) {
      return fallBack(grokRequests, automationFailure(error));
    }

    const done = [...settledByTab.values()].filter(
      (status) => status === (send ? "sent" : "typed"),
    ).length;
    if (done >= grokRequests.length) return undefined;
    return fallBack(
      grokRequests,
      `Grok ${send ? "sent" : "got"} the prompt in ${done}/${grokRequests.length} tabs.`,
    );
  };
}

function automationFailure(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return `Typing the prompt in Grok failed: ${message}.`;
}

async function copyToClipboard(prompt: string): Promise<void> {
  // Loaded lazily so tests can import this module without Raycast.
  const { Clipboard } = await import("@raycast/api");
  await Clipboard.copy(prompt);
}

/**
 * Page script for one grok.com tab. It claims a tab loaded from one of the
 * opened URLs once the composer is ready and reports "pending", then "sent",
 * "typed" (when not sending), or "failed". The composer and Send button are
 * found by attributes that don't change with the interface language.
 */
export function buildGrokTypingScript(
  prompt: string,
  urls: string[],
  send: boolean,
  runId: string,
  deadline: number,
): string {
  return `(() => {
  // Keyed by run: a tab belongs to the first run that claims it.
  const runs = (window.__multiAiChatGrok ??= {});
  const runId = ${JSON.stringify(runId)};
  if (runs[runId]) return runs[runId];
  if (Object.keys(runs).length > 0) return "";
  // Grok keeps the address, but the navigation entry is checked so a tab only
  // counts if it was loaded from the URL, with its unique fragment, opened here.
  const loadedFrom = performance.getEntriesByType("navigation")[0]?.name ?? "";
  // Looked up each time: Grok can replace the composer while it loads.
  const findEditor = () => document.querySelector("[data-query-bar-editor]");
  const beforeDeadline = () => Date.now() < ${deadline};
  if (!${JSON.stringify(urls)}.includes(loadedFrom) || !beforeDeadline() || !findEditor()) return "";
  runs[runId] = "pending";
  const prompt = ${JSON.stringify(prompt)};
  const collapse = (text) => text.replace(/\\s+/g, " ").trim();
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const hasPrompt = (editor) => collapse(editor.innerText) === collapse(prompt);
  // insertText keeps Markdown literal, where a paste would format it. Retyping
  // also covers a draft the page restores or clears while it loads.
  const typePrompt = (editor) => {
    editor.focus();
    document.execCommand("selectAll");
    document.execCommand("insertText", false, prompt);
  };
  (async () => {
    while (beforeDeadline()) {
      const editor = findEditor();
      if (editor && !hasPrompt(editor)) typePrompt(editor);
      await sleep(300);
      // A throttled background tab can wake after the deadline.
      if (!beforeDeadline()) break;
      const liveEditor = findEditor();
      if (!liveEditor || !hasPrompt(liveEditor)) continue;
      if (!${send}) {
        runs[runId] = "typed";
        return;
      }
      const sendButton = document.querySelector('button[data-testid="chat-submit"]');
      if (sendButton && !sendButton.disabled && sendButton.getAttribute("aria-disabled") !== "true") {
        sendButton.click();
        runs[runId] = "sent";
        return;
      }
    }
    runs[runId] = "failed";
  })().catch(() => {
    runs[runId] = "failed";
  });
  return "pending";
})()`;
}
