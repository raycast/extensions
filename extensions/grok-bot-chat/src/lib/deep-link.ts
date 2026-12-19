import { PROMPT_CHARACTER_LIMIT } from "./constants";

export type DeepLinkResult = { ok: true; url: string } | { ok: false; reason: "empty" | "too-long" };

/**
 * Builds a documented Grok Bot prompt link.
 * Text longer than 1,000 characters is refused so the caller cannot open a shortened link.
 */
export function buildPromptDeepLink(text: string, botId?: string): DeepLinkResult {
  if (text.length === 0) return { ok: false, reason: "empty" };
  if (text.length > PROMPT_CHARACTER_LIMIT) return { ok: false, reason: "too-long" };

  const parts = [`text=${encodeURIComponent(text)}`];
  if (botId) parts.unshift(`id=${encodeURIComponent(botId)}`);
  return { ok: true, url: `grokbot://app/v1/prompt?${parts.join("&")}` };
}

/** Opens a bot chat without putting text in the link. */
export function buildChatDeepLink(botId?: string): string {
  if (!botId) return "grokbot://app/v1/prompt";
  return `grokbot://app/v1/prompt?id=${encodeURIComponent(botId)}`;
}
