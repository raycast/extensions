import type { InboxThread } from "shipmail";

import { failureMessage } from "./failure-message";
import { inboxFolderId } from "./inbox";
import { inboxSelection, survivingConversationId, type InboxSelection, type MailboxRef, type ThreadItem } from "./mail";
import type { PermissionId } from "./permission";
import { replySource, type ReplySource } from "./reply";
import type { Session } from "./session";

export type ThreadTarget = {
  readonly mailbox: MailboxRef;
  readonly conversationId: string | null;
  readonly subject: string;
  readonly senderEmail: string | null;
  readonly unread: boolean | null;
  readonly inbox: InboxSelection | "load";
  readonly version: number | null | "load";
};

export type LoadedConversation = { readonly thread: InboxThread; readonly inboxFolderId: string | null };

export function targetOf(item: ThreadItem): ThreadTarget {
  return {
    mailbox: item.mailbox,
    conversationId: item.conversationId,
    subject: item.subject,
    senderEmail: item.senderEmail,
    unread: item.unread,
    inbox: item.inbox,
    version: item.attention ? item.attention.version : "load",
  };
}

export async function loadConversation(
  session: Session,
  mailbox: MailboxRef,
  conversationId: string,
): Promise<LoadedConversation> {
  const [thread, folderId] = await Promise.all([
    session.client.mailboxes.getInboxThread(mailbox.id, conversationId),
    inboxFolderId(session, mailbox.id),
  ]);
  return { thread, inboxFolderId: folderId };
}

export async function loadReplySource(
  session: Session,
  mailbox: MailboxRef,
  conversationId: string,
): Promise<ReplySource> {
  const { mailboxes } = session.client;
  const [thread, identities] = await Promise.all([
    mailboxes.getInboxThread(mailbox.id, conversationId),
    mailboxes.listIdentities(mailbox.id),
  ]);
  const selfAddresses = [mailbox.email, thread.address, ...identities.data.map((identity) => identity.email)];
  const current = survivingConversationId(thread, conversationId);
  return replySource(
    thread.data.filter((message) => message.conversation_id === current),
    selfAddresses,
  );
}

export class ReadStepError extends Error {
  constructor(readonly reason: unknown) {
    super(failureMessage(reason));
  }
}

async function readStep<T>(task: Promise<T>): Promise<T> {
  try {
    return await task;
  } catch (error) {
    throw new ReadStepError(error);
  }
}

async function currentInbox(session: Session, target: ThreadTarget): Promise<InboxSelection> {
  if (target.inbox !== "load") return target.inbox;
  if (target.conversationId === null) return { folderId: null, messageIds: [] };
  const { thread, inboxFolderId } = await readStep(loadConversation(session, target.mailbox, target.conversationId));
  return inboxSelection(thread.data, inboxFolderId, survivingConversationId(thread, target.conversationId));
}

async function inInbox(session: Session, target: ThreadTarget): Promise<{ folderId: string; ids: readonly string[] }> {
  const selection = await currentInbox(session, target);
  if (selection.folderId === null || selection.messageIds.length === 0) {
    throw new Error("Nothing in this conversation is in the Inbox any more.");
  }
  return { folderId: selection.folderId, ids: selection.messageIds };
}

export async function updateAttention(
  session: Session,
  target: ThreadTarget,
  change: { readonly done: true } | { readonly follow_up_at: string },
): Promise<void> {
  const { conversationId } = target;
  if (conversationId === null) throw new Error("Shipmail has not filed this message in a conversation yet.");
  const { mailboxes } = session.client;
  const version =
    target.version === "load"
      ? (await readStep(mailboxes.getInboxThread(target.mailbox.id, conversationId))).version
      : target.version;
  if (version === null) throw new Error("Shipmail does not track this conversation's workflow yet.");
  await mailboxes.updateInboxThreadAttention(target.mailbox.id, conversationId, {
    ...change,
    expected_version: version,
  });
}

export class PartialWriteError extends Error {
  constructor(
    readonly done: number,
    readonly total: number,
    readonly reason: unknown,
  ) {
    super(failureMessage(reason));
  }
}

export type OrganizeFailure = {
  readonly title: string;
  readonly reason: unknown;
  readonly permission: Extract<PermissionId, "mail_read" | "mail_organize">;
  readonly partial: boolean;
};

export function organizeFailure(
  error: unknown,
  failure: string,
  partialTitle?: (done: number, total: number) => string,
): OrganizeFailure {
  if (error instanceof ReadStepError) {
    return { title: failure, reason: error.reason, permission: "mail_read", partial: false };
  }
  const reason = error instanceof PartialWriteError ? error.reason : error;
  if (error instanceof PartialWriteError && error.done > 0 && partialTitle) {
    return { title: partialTitle(error.done, error.total), reason, permission: "mail_organize", partial: true };
  }
  return { title: failure, reason, permission: "mail_organize", partial: false };
}

export async function writeEach(ids: readonly string[], write: (id: string) => Promise<unknown>): Promise<void> {
  let done = 0;
  for (const id of ids) {
    try {
      await write(id);
    } catch (error) {
      throw new PartialWriteError(done, ids.length, error);
    }
    done += 1;
  }
}

export async function moveMessages(session: Session, target: ThreadTarget, role: "archive" | "trash"): Promise<void> {
  const { folderId, ids } = await inInbox(session, target);
  return writeEach(ids, (id) =>
    session.client.mailboxes.moveInboxMessage(target.mailbox.id, id, { from_folder_id: folderId, target_role: role }),
  );
}

export async function setRead(session: Session, target: ThreadTarget, read: boolean): Promise<void> {
  const { ids } = await inInbox(session, target);
  return writeEach(ids, (id) => session.client.mailboxes.updateInboxMessage(target.mailbox.id, id, { read }));
}

function atNine(date: Date): Date {
  date.setHours(9, 0, 0, 0);
  return date;
}

export function tomorrowAtNine(now = new Date()): Date {
  const date = new Date(now);
  date.setDate(date.getDate() + 1);
  return atNine(date);
}

export function nextMondayAtNine(now = new Date()): Date {
  const date = new Date(now);
  date.setDate(date.getDate() + ((8 - date.getDay()) % 7 || 7));
  return atNine(date);
}

export function readStateActions(unread: boolean | null): readonly boolean[] {
  if (unread === null) return [true, false];
  return [unread];
}

export function messagesLabel(verb: string, count: number | null): string {
  if (count === null) return verb;
  return count === 1 ? `${verb} Message` : `${verb} ${count} Messages`;
}
