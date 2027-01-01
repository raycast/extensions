import { groupMessages, newestFirst, type MailboxRef, type MessageSummary, type ThreadItem } from "./mail";

export type MailboxChunk = {
  readonly mailbox: MailboxRef;
  readonly inboxFolderId: string | null;
  readonly needsYou: readonly ThreadItem[];
  readonly messages: readonly MessageSummary[];
  readonly cursors: { readonly threads: string | null; readonly messages: string | null };
};

export type InboxSections = { readonly needsYou: readonly ThreadItem[]; readonly inbox: readonly ThreadItem[] };

function uniqueBy<T>(items: readonly T[], key: (item: T) => string): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const value = key(item);
    if (seen.has(value)) return false;
    seen.add(value);
    return true;
  });
}

export function appendChunk(current: MailboxChunk, next: MailboxChunk): MailboxChunk {
  return {
    ...current,
    needsYou: uniqueBy([...current.needsYou, ...next.needsYou], (item) => item.key),
    messages: uniqueBy([...current.messages, ...next.messages], (message) => message.id),
    cursors: next.cursors,
  };
}

export function chunkHasMore(chunk: MailboxChunk): boolean {
  return chunk.cursors.threads !== null || chunk.cursors.messages !== null;
}

export function hasMore(chunks: readonly MailboxChunk[]): boolean {
  return chunks.some(chunkHasMore);
}

export function sectionsOf(chunks: readonly MailboxChunk[], scope: "inbox" | "search"): InboxSections {
  const needsYou = chunks.flatMap((chunk) =>
    chunk.needsYou.map((item) => ({
      ...item,
      unread: chunk.messages.some((message) => message.conversationId === item.conversationId && message.unread)
        ? true
        : null,
    })),
  );
  const inbox = chunks.flatMap((chunk) => {
    const shown = new Set(chunk.needsYou.flatMap((item) => (item.conversationId ? [item.conversationId] : [])));
    return groupMessages(chunk.mailbox, chunk.inboxFolderId, chunk.messages, {
      exclude: shown,
      wholeConversation: scope === "inbox",
    });
  });
  const dateOf = (item: ThreadItem) => item.date;
  return { needsYou: newestFirst(needsYou, dateOf), inbox: newestFirst(inbox, dateOf) };
}

export function rowCount(sections: InboxSections): number {
  return sections.needsYou.length + sections.inbox.length;
}
