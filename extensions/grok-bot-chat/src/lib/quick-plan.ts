import { buildPromptDeepLink } from "./deep-link";
import type { WebhookTarget } from "./types";

export type QuickPlan =
  | { action: "empty" }
  | { action: "webhook"; message: string; target: WebhookTarget }
  | { action: "deep-link"; message: string; url: string }
  | { action: "copy-too-long"; message: string };

/**
 * Quick Message always targets the primary bot.
 * A configured primary webhook sends in the background. Otherwise the prompt link omits a bot id.
 */
export function planQuickMessage(input: { message: string; primaryWebhook: WebhookTarget | null }): QuickPlan {
  const message = input.message.trim();
  if (!message) return { action: "empty" };
  if (input.primaryWebhook) return { action: "webhook", message, target: input.primaryWebhook };

  const link = buildPromptDeepLink(message);
  if (link.ok) return { action: "deep-link", message, url: link.url };
  if (link.reason === "too-long") return { action: "copy-too-long", message };
  return { action: "empty" };
}
