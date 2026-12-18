// Messages sent from a chat view that the local store doesn't have yet. No Raycast imports, so it can be tested.
import type { Message } from "../api";
import { messagePreview } from "./text.ts";
import { entryFromMessage, type TranscriptEntry } from "./transcript.ts";

/** A message sent from this view that isn't in the local store yet. */
export interface Pending {
  key: string;
  conversationId: string;
  body: string;
  quote?: Message;
  createdAt: number;
  state: "sending" | "sent" | "failed";
  sentAt?: number;
  error?: string;
}

/** Timestamps of our own messages that the store already has. */
export function sentTimestamps(messages: Pick<Message, "outgoing" | "sentAt">[]): Set<number> {
  return new Set(messages.filter((m) => m.outgoing).map((m) => m.sentAt));
}

/** True once the store holds the real message, so the placeholder can go. */
export function isDelivered(p: Pending, sent: Set<number>): boolean {
  return p.state === "sent" && p.sentAt !== undefined && sent.has(p.sentAt);
}

/** Drops placeholders whose real message is stored; returns the same array if nothing changed. */
export function withoutDelivered(list: Pending[], sent: Set<number>): Pending[] {
  const next = list.filter((p) => !isDelivered(p, sent));
  return next.length === list.length ? list : next;
}

export function pendingEntry(p: Pending): TranscriptEntry {
  return {
    author: "You",
    outgoing: true,
    at: p.createdAt,
    body: p.body,
    quote: p.quote ? { author: p.quote.authorName, text: messagePreview(p.quote) } : null,
    attachments: [],
    sticker: false,
    deleted: false,
    edited: false,
    reactions: [],
    status: p.state === "failed" ? "failed" : "sending",
    error: p.error,
  };
}

/**
 * The transcript of one chat: stored messages oldest first (the store returns them newest first),
 * then this chat's placeholders that aren't stored yet.
 */
export function chatEntries(conversationId: string, newestFirst: Message[], pending: Pending[]): TranscriptEntry[] {
  const sent = sentTimestamps(newestFirst);
  const bySentAt = new Map(newestFirst.map((m) => [m.sentAt, m]));
  const stored = [...newestFirst].reverse().map((m) => entryFromMessage(m, bySentAt));
  const mine = pending.filter((p) => p.conversationId === conversationId && !isDelivered(p, sent)).map(pendingEntry);
  return [...stored, ...mine];
}
