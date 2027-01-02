import type { Message } from "./types";

export function renderMessages(botName: string, messages: Message[]): string {
  const safeName = botName.replace(/\s+/g, " ").trim() || "Grok Bot";
  const lines = [`# ${safeName}`, ""];
  if (messages.length === 0) {
    lines.push("No recent messages are cached for this bot.");
    return lines.join("\n");
  }

  for (const message of messages) {
    const who = message.role === "user" ? "You" : "Bot";
    const when = message.createdAt ? ` · ${message.createdAt}` : "";
    lines.push(`**${who}**${when}`, "", message.text, "");
  }
  return lines.join("\n");
}
