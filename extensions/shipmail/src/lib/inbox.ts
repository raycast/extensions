import type { ShipmailClient } from "shipmail";

import { forEachMailbox } from "./concurrency";
import { appendChunk, chunkHasMore, type MailboxChunk } from "./inbox-sections";
import { inboxFolderIdOf, NEEDS_YOU_STATES, summarize, summaryItem, type MailboxRef } from "./mail";
import type { Session } from "./session";

export const PAGE_SIZE = 50;
export const SEARCH_PAGE_SIZE = 25;

const inboxFolders = new WeakMap<ShipmailClient, Map<string, Promise<string | null>>>();

export function inboxFolderId(session: Session, mailboxId: string): Promise<string | null> {
  const folders = inboxFolders.get(session.client) ?? new Map<string, Promise<string | null>>();
  inboxFolders.set(session.client, folders);
  const cached = folders.get(mailboxId);
  if (cached) return cached;
  const loading = session.client.mailboxes.listFolders(mailboxId).then((page) => inboxFolderIdOf(page.data));
  loading.catch(() => folders.delete(mailboxId));
  folders.set(mailboxId, loading);
  return loading;
}

const NO_PAGE = { data: [], pagination: { has_more: false, next_cursor: null } } as const;

async function inboxPage(
  session: Session,
  mailbox: MailboxRef,
  folderId: string | null,
  cursors: MailboxChunk["cursors"] | null,
): Promise<MailboxChunk> {
  const { mailboxes } = session.client;
  // The default thread query leaves out due follow-ups, so both states are named.
  const [attention, messages] = await Promise.all([
    cursors && cursors.threads === null
      ? NO_PAGE
      : mailboxes.listInboxThreads(mailbox.id, {
          attention_state: NEEDS_YOU_STATES,
          sort_by: "last_message_at",
          order: "desc",
          limit: PAGE_SIZE,
          cursor: cursors?.threads ?? undefined,
        }),
    cursors && cursors.messages === null
      ? NO_PAGE
      : mailboxes.listInboxMessages(mailbox.id, {
          folder_role: "inbox",
          limit: PAGE_SIZE,
          cursor: cursors?.messages ?? undefined,
        }),
  ]);
  return {
    mailbox,
    inboxFolderId: folderId,
    needsYou: attention.data.map((summary) => summaryItem(mailbox, summary)),
    messages: messages.data.map((message) => summarize(message, folderId)),
    cursors: {
      threads: attention.pagination.has_more ? attention.pagination.next_cursor : null,
      messages: messages.pagination.has_more ? messages.pagination.next_cursor : null,
    },
  };
}

export function loadInbox(session: Session, mailboxes: readonly MailboxRef[]): Promise<MailboxChunk[]> {
  return forEachMailbox(mailboxes, async (mailbox) =>
    inboxPage(session, mailbox, await inboxFolderId(session, mailbox.id), null),
  );
}

export function loadMoreInbox(session: Session, chunks: readonly MailboxChunk[]): Promise<MailboxChunk[]> {
  return forEachMailbox(chunks, async (chunk) =>
    chunkHasMore(chunk)
      ? appendChunk(chunk, await inboxPage(session, chunk.mailbox, chunk.inboxFolderId, chunk.cursors))
      : chunk,
  );
}

async function searchPage(
  session: Session,
  mailbox: MailboxRef,
  searchText: string,
  cursor: string | null,
): Promise<MailboxChunk> {
  const [inboxId, page] = await Promise.all([
    inboxFolderId(session, mailbox.id),
    session.client.mailboxes.listInboxMessages(mailbox.id, {
      search_text: searchText,
      limit: SEARCH_PAGE_SIZE,
      cursor: cursor ?? undefined,
    }),
  ]);
  return {
    mailbox,
    inboxFolderId: inboxId,
    needsYou: [],
    messages: page.data.map((message) => summarize(message, inboxId)),
    cursors: { threads: null, messages: page.pagination.has_more ? page.pagination.next_cursor : null },
  };
}

export function searchMailboxes(
  session: Session,
  mailboxes: readonly MailboxRef[],
  searchText: string,
): Promise<MailboxChunk[]> {
  return forEachMailbox(mailboxes, (mailbox) => searchPage(session, mailbox, searchText, null));
}

export function loadMoreSearch(
  session: Session,
  chunks: readonly MailboxChunk[],
  searchText: string,
): Promise<MailboxChunk[]> {
  return forEachMailbox(chunks, async (chunk) =>
    chunk.cursors.messages === null
      ? chunk
      : appendChunk(chunk, await searchPage(session, chunk.mailbox, searchText, chunk.cursors.messages)),
  );
}
