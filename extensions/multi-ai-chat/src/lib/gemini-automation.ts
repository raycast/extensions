import { randomUUID } from "node:crypto";
import { findSupportedBrowser, readDefaultBrowser } from "./grok-auto-send.js";
import type { GeminiOptions } from "./prompt-urls.js";
import { type AutomationRunner, runTabAutomation } from "./tab-automation.js";

const ORIGIN = "https://gemini.google.com";
// Gemini loads slower than the other chats, and Deep research adds menu steps.
const TIMEOUT_MS = 30_000;
const POLL_INTERVAL_MS = 750;

interface GeminiRequest {
  service: { id: string };
  url: string;
}

type GeminiSender = (
  openedRequests: GeminiRequest[],
) => Promise<string | undefined>;

const isGemini = (request: GeminiRequest) => request.service.id === "gemini";

/**
 * Call before opening tabs: records the Gemini tabs that already exist so the
 * returned sender only touches tabs opened afterwards. Gemini can't take a
 * prompt from its URL, so the sender types the prompt and sends it, first
 * turning on Deep research when asked. If Deep research can't be turned on,
 * the prompt is typed but left unsent.
 */
export async function startGeminiPrompts(
  requests: GeminiRequest[],
  prompt: string,
  options: GeminiOptions | undefined,
  browserBundleId: string,
  runScript: AutomationRunner = runTabAutomation,
  timeoutMs = TIMEOUT_MS,
  resolveDefaultBrowser: () => Promise<string> = readDefaultBrowser,
): Promise<GeminiSender> {
  if (!requests.some(isGemini)) return async () => undefined;
  // An empty preference means the system default browser.
  const browser = findSupportedBrowser(
    browserBundleId || (await resolveDefaultBrowser().catch(() => "")),
  );
  // Warnings only matter if a Gemini tab actually opened.
  const warnIfOpened =
    (warning: string): GeminiSender =>
    async (opened) =>
      opened.some(isGemini) ? warning : undefined;
  if (!browser) {
    return warnIfOpened(
      "Gemini needs Chrome, Vivaldi, Brave, or Edge as the browser to type the prompt; paste it manually.",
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
    const geminiRequests = openedRequests.filter(isGemini);
    if (geminiRequests.length === 0) return undefined;
    const deadline = Date.now() + timeoutMs;
    // The page stops before the poller gives up, so a late click can't race a
    // "send manually" warning.
    const pageScript = buildGeminiPageScript(
      prompt,
      geminiRequests.map(({ url }) => url),
      options?.deepResearch === true,
      randomUUID(),
      deadline - 2 * POLL_INTERVAL_MS,
    );
    // Final results by tab, kept even if a sent tab is closed before the end.
    const settledByTab = new Map<string, string>();
    const claimed = new Set<string>();

    try {
      for (;;) {
        const { statuses } = await runScript(browser, pageScript, {
          origin: ORIGIN,
          skip: existingTabIds,
          claimed: [...claimed],
          claimsLeft: geminiRequests.length - claimed.size,
        });
        for (const [tabId, status] of Object.entries(statuses)) {
          if (!status) continue;
          claimed.add(tabId);
          if (["sent", "unsent", "no-research"].includes(status)) {
            settledByTab.set(tabId, status);
          }
        }
        if (settledByTab.size >= geminiRequests.length) break;
        if (Date.now() >= deadline) break;
        await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
      }
    } catch (error) {
      return automationFailure(error);
    }

    const statuses = [...settledByTab.values()];
    const sent = statuses.filter((status) => status === "sent").length;
    return (
      [
        sent < geminiRequests.length
          ? `Gemini sent ${sent}/${geminiRequests.length} tabs; send the rest manually.`
          : undefined,
        statuses.includes("no-research")
          ? "Couldn't turn on Gemini Deep research; the prompt was left unsent."
          : undefined,
      ]
        .filter(Boolean)
        .join(" ") || undefined
    );
  };
}

function automationFailure(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return `Gemini automation failed: ${message}`;
}

/**
 * Page script for one gemini.google.com tab. It claims a tab that was loaded
 * from one of the opened URLs once its composer is ready, then reports
 * "pending", and later "sent", "unsent", or "no-research". Elements are found
 * by Gemini's jslog ids, which don't change with the interface language.
 */
export function buildGeminiPageScript(
  prompt: string,
  urls: string[],
  deepResearch: boolean,
  runId: string,
  deadline: number,
): string {
  return `(() => {
  // Keyed by run: a tab belongs to the first run that claims it, so an
  // overlapping run can't send a second prompt in the same conversation.
  const runs = (window.__multiAiChatGemini ??= {});
  const runId = ${JSON.stringify(runId)};
  if (runs[runId]) return runs[runId];
  if (Object.keys(runs).length > 0) return "";
  // Gemini rewrites the address, but the navigation entry keeps the opened URL,
  // including the fragment that is unique to each tab this extension opens.
  const urlKey = (value) => {
    try {
      const url = new URL(value);
      url.searchParams.sort();
      return url.origin + url.pathname + "?" + url.searchParams + url.hash;
    } catch {
      return "";
    }
  };
  const openedUrls = ${JSON.stringify(urls)}.map(urlKey);
  const loadedFrom = urlKey(performance.getEntriesByType("navigation")[0]?.name ?? "");
  const editor = document.querySelector("rich-textarea .ql-editor");
  const toolsButton = document.querySelector('button[jslog^="300142;"]');
  const beforeDeadline = () => Date.now() < ${deadline};
  if (!openedUrls.includes(loadedFrom) || !beforeDeadline() || !editor || !toolsButton) return "";
  runs[runId] = "pending";
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const waitFor = async (selector) => {
    while (beforeDeadline()) {
      const element = document.querySelector(selector);
      if (element) return element;
      await sleep(100);
    }
    throw new Error("timed out waiting for " + selector);
  };
  // Upload & tools → More tools → Deep research. Once on, Deep research shows
  // as a chip button with the same id as its menu item.
  const turnOnDeepResearch = async () => {
    toolsButton.click();
    const moreTools = await waitFor('gem-menu-item[jslog^="308513;"]');
    // "More tools" opens its submenu from the keyboard only.
    moreTools.focus();
    moreTools.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", code: "ArrowRight", keyCode: 39, bubbles: true }));
    (await waitFor('gem-menu-item[jslog^="251250;"]')).click();
    await waitFor('button[jslog^="251250;"]');
  };
  // Gemini restores unsent drafts into new chats, so replace whatever is there.
  const typePrompt = () => {
    editor.focus();
    document.execCommand("selectAll");
    document.execCommand("insertText", false, ${JSON.stringify(prompt)});
  };
  (async () => {
    if (${deepResearch}) {
      try {
        await turnOnDeepResearch();
      } catch {
        document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        typePrompt();
        runs[runId] = "no-research";
        return;
      }
    }
    typePrompt();
    const send = await waitFor('button[jslog^="173899;"]:not([disabled]):not([aria-disabled="true"])');
    // Send only before Raycast gives up waiting, and only the requested prompt.
    if (!beforeDeadline()) throw new Error("deadline passed");
    const collapse = (text) => text.replace(/\\s+/g, " ").trim();
    if (collapse(editor.innerText) !== collapse(${JSON.stringify(prompt)})) throw new Error("draft changed");
    send.click();
    runs[runId] = "sent";
  })().catch(() => {
    runs[runId] = "unsent";
  });
  return "pending";
})()`;
}
