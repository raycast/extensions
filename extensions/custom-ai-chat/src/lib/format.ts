import { Conversation, Message } from "../types";

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/** Compact number for display: 42, 12.5K, 1.2M. */
export function formatCompact(value: number): string {
  if (value < 1000) {
    return String(value);
  }
  if (value < 1_000_000) {
    return `${(value / 1000).toFixed(1).replace(/\.0$/, "")}K`;
  }
  return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
}

export function formatTime(timestamp: number): string {
  const date = new Date(timestamp);
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function getConversationTitle(conversation: Conversation): string {
  for (let i = conversation.messages.length - 1; i >= 0; i--) {
    const message = conversation.messages[i];
    if (message.role === "user") {
      return message.content.replace(/\s+/g, " ").trim() || "New Conversation";
    }
  }
  return conversation.title;
}

function toBlockquote(content: string): string {
  return content;
}

function renderMessage(message: Message, modelName?: string): string {
  const time = formatTime(message.createdAt);

  if (message.role === "user") {
    const meta = ["**You**", `\`${time}\``, modelName ? `\`${modelName}\`` : ""].filter(Boolean).join(" · ");
    return `${meta}\n\n${toBlockquote(message.content)}`;
  }

  const meta = [
    "**AI**",
    message.tokens ? `\`${message.tokens} tokens\`` : "",
    message.status ? `\`${message.status}\`` : "",
  ]
    .filter(Boolean)
    .join(" · ");

  return `${meta}\n\n${toBlockquote(message.content)}`;
}

function groupIntoTurns(messages: Message[]): Message[][] {
  const turns: Message[][] = [];

  for (const message of messages) {
    if (message.role === "user" || turns.length === 0) {
      turns.push([message]);
    } else {
      turns[turns.length - 1].push(message);
    }
  }

  return turns;
}

export function renderConversation(conversation: Conversation): string {
  if (conversation.messages.length === 0) {
    return "_Type a question and press Enter to start the conversation._";
  }

  return groupIntoTurns(conversation.messages)
    .reverse()
    .map((turn) => {
      const modelName = turn.find((message) => message.role === "assistant")?.modelName;
      return turn.map((message) => renderMessage(message, modelName)).join("\n\n");
    })
    .join("\n\n---\n\n");
}
