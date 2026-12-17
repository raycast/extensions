import { startChatGPTReasoning } from "./chatgpt-reasoning.js";
import { startGeminiPrompts } from "./gemini-automation.js";
import { startGrokAutoSend } from "./grok-auto-send.js";
import {
  buildPromptUrlRequests,
  type ChatGPTOptions,
  type GeminiOptions,
  openPromptUrlRequests,
} from "./prompt-urls.js";
import type { BrowserId } from "./presets.js";

/** Opens the prompt's tabs and sends it where the preferences ask for it. */
export async function openPrompt(
  requests: ReturnType<typeof buildPromptUrlRequests>,
  prompt: string,
  options: {
    chatgpt?: ChatGPTOptions;
    gemini?: GeminiOptions;
    browser?: BrowserId;
  },
  preferences: {
    browser: string;
    autoSendChatGPT: boolean;
    autoSendGrok: boolean;
  },
  openUrl: Parameters<typeof openPromptUrlRequests>[2],
) {
  const browser = options.browser ?? preferences.browser;
  const reasoningEffort = options.chatgpt?.reasoningEffort;
  const sendChatGPT =
    reasoningEffort || preferences.autoSendChatGPT
      ? await startChatGPTReasoning(requests, reasoningEffort, browser)
      : undefined;
  const sendGemini = await startGeminiPrompts(
    requests,
    prompt,
    options.gemini,
    browser,
  );
  const sendGrok = preferences.autoSendGrok
    ? await startGrokAutoSend(requests, browser)
    : undefined;
  const result = await openPromptUrlRequests(requests, browser, openUrl);
  const warnings = await Promise.all([
    sendGrok?.(result.opened),
    sendChatGPT?.(result.opened),
    sendGemini(result.opened),
  ]);
  return {
    ...result,
    automationWarning: warnings.filter(Boolean).join("; ") || undefined,
  };
}
