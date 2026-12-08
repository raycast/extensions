import type {
  InboxEmailHeader,
  InboxFullMessage,
  InboxThread,
  InboxThreadAttentionState,
  InboxThreadSummary,
  Mailbox,
  ShipmailClient,
} from "shipmail";
import { z } from "zod";

import { ORIGIN } from "./config";

export type MailboxRef = { readonly id: string; readonly email: string };

export type Attention = {
  readonly state: InboxThreadAttentionState;
  readonly version: number;
  readonly followUpAt: string | null;
};

export type InboxSelection = { readonly folderId: string | null; readonly messageIds: readonly string[] };

export type ThreadItem = {
  readonly key: string;
  readonly mailbox: MailboxRef;
  readonly conversationId: string | null;
  readonly messageId: string | null;
  readonly subject: string;
  readonly senderName: string | null;
  readonly senderEmail: string | null;
  readonly date: string;
  readonly unread: boolean | null;
  readonly inbox: InboxSelection | "load";
  readonly attention: Attention | null;
};

export type MessageSummary = {
  readonly id: string;
  readonly conversationId: string | null;
  readonly subject: string;
  readonly senderName: string | null;
  readonly senderEmail: string | null;
  readonly date: string;
  readonly unread: boolean;
  readonly inInbox: boolean;
};

export const ALL_MAILBOXES = "all";

export const NO_SUBJECT = "(no subject)";

export const NEEDS_YOU_STATES = [
  "needs_reply",
  "follow_up_due",
] as const satisfies readonly InboxThreadAttentionState[];

function mailboxRef(mailbox: Mailbox): MailboxRef {
  return { id: mailbox.id, email: mailbox.email };
}

export async function collect<T>(items: AsyncIterable<T>): Promise<T[]> {
  const collected: T[] = [];
  for await (const item of items) collected.push(item);
  return collected;
}

export async function listMailboxes(client: ShipmailClient): Promise<readonly MailboxRef[]> {
  const mailboxes = await collect(client.mailboxes.listAutoPaginating({ limit: 100 }));
  return mailboxes.filter((mailbox) => mailbox.suspended_at === null).map(mailboxRef);
}

export function mailboxesInScope(mailboxes: readonly MailboxRef[], filter: string): readonly MailboxRef[] {
  return filter === ALL_MAILBOXES ? mailboxes : mailboxes.filter((mailbox) => mailbox.id === filter);
}

function firstAddress(headers: readonly InboxEmailHeader[] | null): InboxEmailHeader | undefined {
  return headers?.find((header) => header.email !== null);
}

export function senderOf(message: Pick<InboxFullMessage, "from">): {
  readonly name: string | null;
  readonly email: string | null;
} {
  const sender = firstAddress(message.from);
  return { name: sender?.name ?? null, email: sender?.email ?? null };
}

export function isUnread(message: Pick<InboxFullMessage, "keywords">): boolean {
  return message.keywords["$seen"] !== true;
}

export function inboxFolderIdOf(
  folders: readonly { readonly id: string; readonly role: string | null }[],
): string | null {
  return folders.find((folder) => folder.role === "inbox")?.id ?? null;
}

export function isInFolder(message: Pick<InboxFullMessage, "folder_ids">, folderId: string | null): boolean {
  return folderId !== null && message.folder_ids.includes(folderId);
}

export function summarize(message: InboxFullMessage, inboxFolderId: string | null): MessageSummary {
  const sender = senderOf(message);
  return {
    id: message.id,
    conversationId: message.conversation_id,
    subject: message.subject || NO_SUBJECT,
    senderName: sender.name,
    senderEmail: sender.email,
    date: message.received_at,
    unread: isUnread(message),
    inInbox: isInFolder(message, inboxFolderId),
  };
}

export function survivingConversationId(thread: Pick<InboxThread, "conversation_id">, requested: string): string {
  return thread.conversation_id ?? requested;
}

export function inboxSelection(
  messages: readonly Pick<InboxFullMessage, "id" | "folder_ids" | "conversation_id">[],
  inboxFolderId: string | null,
  conversationId: string,
): InboxSelection {
  if (inboxFolderId === null) return { folderId: null, messageIds: [] };
  return {
    folderId: inboxFolderId,
    messageIds: messages
      .filter((message) => message.conversation_id === conversationId && isInFolder(message, inboxFolderId))
      .map((message) => message.id),
  };
}

export function summaryItem(mailbox: MailboxRef, summary: InboxThreadSummary): ThreadItem {
  return {
    key: `${mailbox.id}:${summary.conversation_id}`,
    mailbox,
    conversationId: summary.conversation_id,
    messageId: null,
    subject: summary.subject || NO_SUBJECT,
    senderName: null,
    senderEmail: summary.latest_from_address,
    date: summary.last_message_at,
    unread: null,
    inbox: "load",
    attention: { state: summary.attention_state, version: summary.version, followUpAt: summary.follow_up_at },
  };
}

export function groupMessages(
  mailbox: MailboxRef,
  inboxFolderId: string | null,
  messages: readonly MessageSummary[],
  options: { readonly exclude?: ReadonlySet<string>; readonly wholeConversation?: boolean } = {},
): ThreadItem[] {
  const exclude = options.exclude ?? new Set<string>();
  const groups = new Map<string, MessageSummary[]>();
  for (const message of newestFirst(messages, (entry) => entry.date)) {
    if (message.conversationId !== null && exclude.has(message.conversationId)) continue;
    const key = message.conversationId === null ? `message:${message.id}` : `conversation:${message.conversationId}`;
    const group = groups.get(key);
    if (group) {
      if (!group.some((entry) => entry.id === message.id)) group.push(message);
    } else {
      groups.set(key, [message]);
    }
  }
  return [...groups].flatMap(([key, group]) => {
    const newest = group[0];
    if (!newest) return [];
    const inInbox = group.filter((message) => message.inInbox);
    return [
      {
        key: `${mailbox.id}:${key}`,
        mailbox,
        conversationId: newest.conversationId,
        messageId: newest.id,
        subject: newest.subject,
        senderName: newest.senderName,
        senderEmail: newest.senderEmail,
        date: newest.date,
        unread: (inInbox.length > 0 ? inInbox : group).some((message) => message.unread),
        inbox:
          options.wholeConversation === true && newest.conversationId !== null
            ? "load"
            : { folderId: inboxFolderId, messageIds: inInbox.map((message) => message.id) },
        attention: null,
      },
    ];
  });
}

export function newestFirst<T>(items: readonly T[], dateOf: (item: T) => string): T[] {
  return [...items].sort((a, b) => Date.parse(dateOf(b)) - Date.parse(dateOf(a)));
}

const verificationCodeSchema = z.object({ verification_code: z.string().min(1).nullable().optional() });

// The published SDK predates `verification_code`, so the field is read from the payload here.
export function verificationCodeOf(message: object): string | null {
  const parsed = verificationCodeSchema.safeParse(message);
  return parsed.success ? (parsed.data.verification_code ?? null) : null;
}

export function formatDate(value: string): string {
  return new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export function senderLabel(name: string | null, email: string | null): string {
  if (name && email) return `${name} <${email}>`;
  return name ?? email ?? "Unknown sender";
}

export function conversationUrl(organizationId: string, conversationId: string, mailboxEmail: string): string {
  const inbox = `/inbox?${new URLSearchParams({ thread: conversationId, threadMailbox: mailboxEmail }).toString()}`;
  return `${ORIGIN}/open?${new URLSearchParams({ org: organizationId, to: inbox }).toString()}`;
}
