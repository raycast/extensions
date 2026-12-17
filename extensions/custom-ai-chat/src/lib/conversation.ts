import { randomUUID } from "node:crypto";
import type { ChatMessage, Conversation, Message, MessageStatus } from "../types";

export function createMessage(
  role: Message["role"],
  content: string,
  modelName?: string,
  status?: MessageStatus,
): Message {
  return {
    id: `m-${randomUUID()}`,
    role,
    content,
    createdAt: Date.now(),
    modelName,
    status,
  };
}

export function createConversation(): Conversation {
  const now = Date.now();
  return {
    id: `c-${randomUUID()}`,
    title: "New Conversation",
    createdAt: now,
    updatedAt: now,
    messages: [],
  };
}

export function titleFromPrompt(prompt: string): string {
  return prompt.replace(/\s+/g, " ").trim().slice(0, 30) || "New Conversation";
}

export function toChatMessages(messages: Message[]): ChatMessage[] {
  return messages
    .filter((message) => {
      if (message.content.trim().length === 0) {
        return false;
      }
      if (message.role === "user") {
        return true;
      }
      return message.status === "Done";
    })
    .map((message) => ({
      role: message.role,
      content: message.content,
    }));
}

export function findLastTurn(messages: Message[]): { userIndex: number; assistantIndex: number } | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role !== "assistant") {
      continue;
    }
    for (let j = i - 1; j >= 0; j--) {
      if (messages[j].role === "user") {
        return { userIndex: j, assistantIndex: i };
      }
    }
    return null;
  }
  return null;
}

export function sortConversations(conversations: Conversation[]): Conversation[] {
  return [...conversations].sort((a, b) => b.updatedAt - a.updatedAt);
}

const IN_FLIGHT_STATUSES: MessageStatus[] = ["Sending", "Generating"];

export function hasInFlightMessage(conversation: Conversation): boolean {
  return conversation.messages.some((message) => message.status && IN_FLIGHT_STATUSES.includes(message.status));
}

export function hasStreamingMessages(conversations: Conversation[]): boolean {
  return conversations.some(hasInFlightMessage);
}

export function repairInterruptedMessages(conversations: Conversation[]): Conversation[] {
  return conversations.map((conversation) => ({
    ...conversation,
    messages: conversation.messages.map((message) =>
      message.status && IN_FLIGHT_STATUSES.includes(message.status)
        ? { ...message, status: "Interrupted" as const }
        : message,
    ),
  }));
}
