import { buildChatDeepLink, buildPromptDeepLink } from "./deep-link";
import type { SendMethod, WebhookTarget } from "./types";

export type ChatPlan =
  | { action: "empty" }
  | { action: "webhook"; message: string; target: WebhookTarget }
  | { action: "deep-link"; message: string; url: string }
  | { action: "copy-too-long"; message: string; chatUrl: string };

export function planChatSend(input: {
  message: string;
  method: SendMethod;
  botId: string;
  webhook: WebhookTarget | null;
}): ChatPlan {
  const message = input.message.trim();
  if (!message) return { action: "empty" };

  if (input.method === "webhook" && input.webhook) {
    return { action: "webhook", message, target: input.webhook };
  }

  const link = buildPromptDeepLink(message, input.botId);
  if (link.ok) return { action: "deep-link", message, url: link.url };
  if (link.reason === "too-long") {
    return { action: "copy-too-long", message, chatUrl: buildChatDeepLink(input.botId) };
  }
  return { action: "empty" };
}

/** Plans Enter on a bot in Chat with Grok Bot. The compose form stays closed. */
export function planChatMessage(input: {
  message: string;
  method: SendMethod;
  botId: string;
  webhook: WebhookTarget | null;
}): ChatPlan {
  return planChatSend(input);
}

export function defaultSendMethod(preference: string | undefined, hasWebhook: boolean): SendMethod {
  if (!hasWebhook) return "prompt-link";
  return preference === "webhook" ? "webhook" : "prompt-link";
}
