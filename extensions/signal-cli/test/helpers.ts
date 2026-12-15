// Builders for test data.
import type { Attachment, Message } from "../src/api.ts";
import type { TranscriptEntry } from "../src/lib/transcript.ts";

let nextId = 1;

export function message(over: Partial<Message> = {}): Message {
  const sentAt = over.sentAt ?? 1_765_000_000_000;
  return {
    id: nextId++,
    authorKey: "11111111-1111-4111-8111-111111111111",
    authorUuid: "11111111-1111-4111-8111-111111111111",
    authorNumber: "+4911111111",
    authorName: "Alice",
    sentAt,
    receivedAt: sentAt,
    outgoing: false,
    body: "hi",
    quote: null,
    attachments: [],
    sticker: false,
    readAt: null,
    deleted: false,
    editedAt: null,
    status: null,
    expiresAt: null,
    reactions: [],
    ...over,
  };
}

export function attachment(over: Partial<Attachment> = {}): Attachment {
  return {
    id: "a.jpg",
    contentType: "image/jpeg",
    filename: "a.jpg",
    size: 2048,
    width: null,
    height: null,
    caption: null,
    path: null,
    ...over,
  };
}

export function entry(over: Partial<TranscriptEntry> = {}): TranscriptEntry {
  return {
    author: "Alice",
    outgoing: false,
    at: 1_765_000_000_000,
    body: "hi",
    quote: null,
    attachments: [],
    sticker: false,
    deleted: false,
    edited: false,
    reactions: [],
    status: null,
    ...over,
  };
}
