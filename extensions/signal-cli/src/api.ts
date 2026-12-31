import { environment, getPreferenceValues } from "@raycast/api";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { NotSetUpError, SignalService, type LinkedDevice } from "./signal/service.ts";
import { CONFIG_PATH } from "./signal/config.ts";

export { NotSetUpError };
export type { LinkedDevice };

export type ConversationType = "direct" | "group";

export interface Conversation {
  id: string;
  type: ConversationType;
  peerUuid: string | null;
  peerNumber: string | null;
  groupId: string | null;
  name: string;
  number: string | null;
  username: string | null;
  lastMessageAt: number;
  unread: number;
  lastBody: string | null;
  lastOutgoing: number | null;
  lastAttachments: string | null;
  lastSticker: number | null;
  lastDeleted: number | null;
  lastAuthor: string | null;
}

export interface Attachment {
  id: string | null;
  contentType: string;
  filename: string | null;
  size: number | null;
  width: number | null;
  height: number | null;
  caption: string | null;
  path: string | null;
}

export interface Message {
  id: number;
  authorKey: string;
  authorUuid: string | null;
  authorNumber: string | null;
  authorName: string;
  sentAt: number;
  receivedAt: number;
  outgoing: boolean;
  body: string | null;
  quote: { timestamp: number; authorUuid: string | null; authorNumber: string | null; text: string | null } | null;
  attachments: Attachment[];
  sticker: boolean;
  readAt: number | null;
  deleted: boolean;
  editedAt: number | null;
  status: "sent" | "delivered" | "read" | "viewed" | null;
  expiresAt: number | null;
  reactions: { emoji: string; author: string }[];
}

export interface Recipient {
  id: string;
  type: ConversationType;
  name: string;
  uuid?: string | null;
  number?: string | null;
  username?: string | null;
  groupId?: string | null;
  isContact?: number;
  lastMessageAt: number | null;
}

export interface Health {
  ok: boolean;
  account: string;
  uuid: string | null;
  signalCli: string;
  lastSyncAt: number | null;
  lastSyncError: string | null;
  lastEventAt: number | null;
  contactsRefreshedAt: number | null;
  unread: number;
  syncRunning: boolean;
  configPath: string;
  signalDataDir: string;
}

export interface UnreadMessage extends Message {
  conversationId: string;
  conversation: { id: string; name: string; type: ConversationType; number: string | null } | null;
}

let service: SignalService | undefined;

/**
 * The demo folder made by `npm run demo:on` (made-up chats for Store screenshots). Only development
 * builds look at it, so a Store install always uses the real account.
 */
function demoDir(): string | undefined {
  const dir = join(environment.supportPath, "demo");
  return environment.isDevelopment && existsSync(join(dir, "enabled")) ? dir : undefined;
}

/** The local Signal service; the database lives in the extension's support directory. */
function signal(): SignalService {
  if (!service) {
    const prefs = getPreferenceValues<Preferences>();
    const demo = demoDir();
    service = new SignalService(demo ?? environment.supportPath, demo ? join(demo, "config.json") : CONFIG_PATH, {
      sendReadReceipts: prefs.sendReadReceipts,
      downloadAttachments: prefs.downloadAttachments,
      keepDays: Number(prefs.keepMessages) || 0,
      offline: !!demo,
    });
  }
  return service;
}

/** Drops the cached service so the next call reads the config again (after setup wrote it). */
export function resetService(): void {
  service?.close();
  service = undefined;
}

// Reads are synchronous SQLite queries, wrapped in promises so the UI hooks can use them.
const read = <T>(fn: (s: SignalService) => unknown) => Promise.resolve().then(() => fn(signal()) as T);

export const getHealth = () => read<Health>((s) => s.health());
export const getConversations = (unreadOnly = false) => read<Conversation[]>((s) => s.conversations(unreadOnly));
export const getMessages = (conversationId: string, before?: number, limit = 50) =>
  read<Message[]>((s) => s.messages(conversationId, before, limit));
export const getRecipients = () => read<Recipient[]>((s) => s.recipients());
/** All unread incoming messages, oldest first. */
export const getUnread = () => read<UnreadMessage[]>((s) => s.unread());

/** Pulls new messages from Signal (one signal-cli run). Resolves with ran=false if a sync was already running. */
export const sync = () => signal().sync();
export const refreshContacts = () => signal().refreshContacts();
export const markRead = (conversationId: string) => signal().markRead(conversationId);
export const listDevices = () => signal().listDevices();
export const renameDevice = (name: string) => signal().renameDevice(name);

/** Unlinks this Mac: stops delivery, deletes signal-cli's keys, the config and the message store. */
export async function unlink() {
  const result = await signal().unlink();
  service = undefined; // its store is closed and its config is gone
  return result;
}

export const react = (conversationId: string, message: Message, emoji: string, remove = false) =>
  signal().react({
    conversationId,
    targetAuthorKey: message.authorKey,
    targetTimestamp: message.sentAt,
    emoji,
    remove,
  });

export const sendMessage = (opts: {
  conversationId: string;
  message: string;
  attachments?: string[];
  quote?: { authorKey: string; timestamp: number; text: string | null };
}) => signal().send(opts);
