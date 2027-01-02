import { randomUUID } from "node:crypto";
import {
  CHATGPT_REASONING_EFFORTS,
  type ChatGPTReasoningEffort,
} from "./presets.js";
import {
  type AutomationRunner,
  findSupportedBrowser,
  readDefaultBrowser,
  runTabAutomation,
} from "./tab-automation.js";

const ORIGIN = "https://chatgpt.com";
// The reasoning trigger's data-selected-reasoning-effort for each level, which
// confirms the slider offers the expected levels; Pro reports the effort the
// Pro model runs at.
const SELECTED_EFFORTS: Record<ChatGPTReasoningEffort, string> = {
  instant: "none",
  medium: "medium",
  high: "high",
  "extra-high": "max",
  pro: "medium",
};
const TIMEOUT_MS = 20_000;
const POLL_INTERVAL_MS = 750;

interface ChatGPTRequest {
  service: { id: string };
  url: string;
}

type ReasoningSender = (
  openedRequests: ChatGPTRequest[],
) => Promise<string | undefined>;

/**
 * Call before opening tabs: records the ChatGPT tabs that already exist so the
 * returned sender only touches tabs opened afterwards. The sender sets
 * ChatGPT's reasoning slider, when an effort is given, and sends the prompt;
 * if the slider can't be set, it still sends with ChatGPT's current level and
 * returns a warning.
 */
export async function startChatGPTReasoning(
  requests: ChatGPTRequest[],
  effort: ChatGPTReasoningEffort | undefined,
  browserBundleId: string,
  runScript: AutomationRunner = runTabAutomation,
  timeoutMs = TIMEOUT_MS,
  resolveDefaultBrowser: () => Promise<string> = readDefaultBrowser,
): Promise<ReasoningSender> {
  const isChatGPT = (request: ChatGPTRequest) =>
    request.service.id === "chatgpt";
  if (!requests.some(isChatGPT)) return async () => undefined;
  // An empty preference means the system default browser.
  const browser = findSupportedBrowser(
    browserBundleId || (await resolveDefaultBrowser().catch(() => "")),
  );
  // Warnings only matter if a ChatGPT tab actually opened.
  const warnIfOpened =
    (warning: string): ReasoningSender =>
    async (opened) =>
      opened.some(isChatGPT) ? warning : undefined;
  if (!browser) {
    return warnIfOpened(
      "ChatGPT auto-send needs Chrome, Vivaldi, Brave, Ardia, or Edge as the browser; send the prompt manually.",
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
    const chatgptRequests = openedRequests.filter(isChatGPT);
    if (chatgptRequests.length === 0) return undefined;
    const prompt = new URL(chatgptRequests[0].url).searchParams.get("q") ?? "";
    const deadline = Date.now() + timeoutMs;
    // The page stops before the poller gives up, so a late click can't race a
    // "send manually" warning.
    const pageScript = buildReasoningPageScript(
      prompt,
      chatgptRequests.map(({ url }) => url),
      effort,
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
          claimsLeft: chatgptRequests.length - claimed.size,
        });
        for (const [tabId, status] of Object.entries(statuses)) {
          if (!status) continue;
          claimed.add(tabId);
          if (["sent", "sent-default", "unsent"].includes(status)) {
            settledByTab.set(tabId, status);
          }
        }
        if (settledByTab.size >= chatgptRequests.length) break;
        if (Date.now() >= deadline) break;
        await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
      }
    } catch (error) {
      return automationFailure(error);
    }

    const statuses = [...settledByTab.values()];
    const sent = statuses.filter((status) => status.startsWith("sent")).length;
    return (
      [
        sent < chatgptRequests.length
          ? `ChatGPT sent ${sent}/${chatgptRequests.length} tabs; send the rest manually.`
          : undefined,
        statuses.includes("sent-default")
          ? "Couldn't set ChatGPT's reasoning level; sent with the current level."
          : undefined,
      ]
        .filter(Boolean)
        .join(" ") || undefined
    );
  };
}

function automationFailure(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return `ChatGPT auto-send failed: ${message}`;
}

/**
 * Page script for one chatgpt.com tab. It claims a tab that was loaded from
 * one of the opened URLs and whose composer still holds the prompt, sets the
 * slider asynchronously (skipped without an effort), and reports
 * "pending", then "sent", "sent-default", or "unsent" on later polls.
 */
export function buildReasoningPageScript(
  prompt: string,
  urls: string[],
  effort: ChatGPTReasoningEffort | undefined,
  runId: string,
  deadline: number,
): string {
  // 1-based slider position; 0 leaves the level as it is.
  const position =
    CHATGPT_REASONING_EFFORTS.findIndex(({ value }) => value === effort) + 1;
  return `(() => {
  // Keyed by run so a tab handled by an earlier run isn't counted again.
  const runs = (window.__multiAiChatReasoning ??= {});
  const runId = ${JSON.stringify(runId)};
  if (runs[runId]) return runs[runId];
  if (Object.values(runs).includes("pending")) return "";
  // The editor renders lines as paragraphs, so compare text without layout.
  const normalize = (text) => text.replace(/\\s+/g, " ").trim();
  const expected = normalize(${JSON.stringify(prompt)});
  // ChatGPT rewrites the address, but the navigation entry keeps the opened
  // URL, which ties the tab to this run's model and temporary-chat options.
  const urlKey = (value) => {
    try {
      const url = new URL(value);
      url.searchParams.sort();
      return url.origin + url.pathname + "?" + url.searchParams;
    } catch {
      return "";
    }
  };
  const openedUrls = ${JSON.stringify(urls)}.map(urlKey);
  const loadedFrom = urlKey(performance.getEntriesByType("navigation")[0]?.name ?? "");
  const target = ${position};
  const targetEffort = ${JSON.stringify(effort ? SELECTED_EFFORTS[effort] : "")};
  const composer = () => document.querySelector('form [contenteditable="true"]');
  const readySendButton = () => {
    const input = composer();
    // The submit type, unlike the label, doesn't change with ChatGPT's language.
    const button = input?.closest("form")?.querySelector('button[type="submit"]');
    return input && normalize(input.innerText) === expected && button && !button.disabled ? button : undefined;
  };
  const beforeDeadline = () => Date.now() < ${deadline};
  if (!openedUrls.includes(loadedFrom) || !beforeDeadline() || !readySendButton()) return "";
  runs[runId] = "pending";
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  // Attributes rather than labels, which follow ChatGPT's language.
  const trigger = () => document.querySelector('form button[data-composer-navigation-target="reasoning"]');
  const readLevel = () => {
    const value = document.querySelector('[role="menu"] [data-reasoning-slider] [aria-valuenow]');
    if (!value) return undefined;
    const [now, min, max] = ["aria-valuenow", "aria-valuemin", "aria-valuemax"].map((name) => Number(value.getAttribute(name)));
    return [now, min, max].every(Number.isInteger) ? { position: now - min + 1, total: max - min + 1 } : undefined;
  };
  const press = async (key) => {
    const slider = document.querySelector('[role="menu"] [data-reasoning-slider]');
    if (!slider || !beforeDeadline()) return false;
    slider.focus();
    slider.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
    await sleep(250);
    return true;
  };
  const moveTo = async (wanted) => {
    for (let steps = 0; steps < 10; steps++) {
      const level = readLevel();
      if (!level || level.position === wanted) break;
      if (!(await press(level.position < wanted ? "ArrowRight" : "ArrowLeft"))) break;
    }
    return readLevel()?.position === wanted;
  };
  const selectLevel = async () => {
    // Right after load the picker can ignore the first open, so retry, but
    // briefly: background tabs throttle timers and the send must still fit.
    const openBy = Date.now() + 5000;
    for (let attempt = 0; attempt < 8 && !readLevel() && Date.now() < openBy && beforeDeadline(); attempt++) {
      const button = trigger();
      if (!button) return false;
      button.focus();
      button.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      for (let i = 0; i < 8 && !readLevel(); i++) await sleep(100);
    }
    const start = readLevel();
    if (!start) return false;
    const selected =
      target <= start.total &&
      (await moveTo(target)) &&
      trigger()?.getAttribute("data-selected-reasoning-effort") === targetEffort;
    // Leave the level the user had if the target isn't offered.
    if (!selected) await moveTo(start.position);
    document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await sleep(300);
    return selected;
  };
  (target ? selectLevel() : Promise.resolve(true))
    .catch(() => false)
    .then((selected) => {
      // Send only the untouched prompt, and only before Raycast gives up.
      const button = beforeDeadline() ? readySendButton() : undefined;
      if (!button) {
        runs[runId] = "unsent";
        return;
      }
      button.click();
      runs[runId] = selected ? "sent" : "sent-default";
    });
  return "pending";
})()`;
}
