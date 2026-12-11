import { useState } from "react";

import { useMemoryData, usePaging, useDiskData } from "./cache";
import type { InboxSections, MailboxChunk } from "./inbox-sections";
import { ALL_MAILBOXES, listMailboxes, mailboxesInScope, type MailboxRef } from "./mail";
import type { Session } from "./session";

export type ThreadList = {
  readonly mailboxes: readonly MailboxRef[];
  readonly setFilter: (filter: string) => void;
  readonly sections: InboxSections;
  readonly showMailbox: boolean;
  readonly isLoading: boolean;
  readonly error: Error | undefined;
  readonly refresh: () => void;
  readonly pagination: { readonly onLoadMore: () => void; readonly hasMore: boolean; readonly pageSize: number };
  readonly offer: "failed" | "more" | null;
};

export function useThreadList(
  session: Session,
  options: {
    readonly scope: "inbox" | "search";
    readonly parts: readonly string[];
    readonly pageSize: number;
    readonly load: (mailboxes: readonly MailboxRef[]) => Promise<MailboxChunk[]>;
    readonly loadMore: (chunks: readonly MailboxChunk[]) => Promise<MailboxChunk[]>;
  },
): ThreadList {
  const [filter, setFilter] = useState(ALL_MAILBOXES);
  const mailboxes = useDiskData(session, ["mailboxes"], () => listMailboxes(session.client), []);
  const scope = mailboxesInScope(mailboxes.data, filter);
  const parts = [...options.parts, ...scope.map((mailbox) => mailbox.id)];
  const first = useMemoryData(session, parts, () => options.load(scope), []);
  const pages = usePaging(JSON.stringify(parts), first.data, {
    ready: !first.isLoading,
    scope: options.scope,
    pageSize: options.pageSize,
    loadMore: options.loadMore,
    need: { permission: "mail_read", session },
  });
  return {
    mailboxes: mailboxes.data,
    setFilter,
    sections: pages.sections,
    showMailbox: filter === ALL_MAILBOXES && mailboxes.data.length > 1,
    isLoading: mailboxes.isLoading || first.isLoading || pages.isLoading,
    error: mailboxes.error ?? first.error,
    refresh: () => {
      pages.reset();
      mailboxes.revalidate();
      first.revalidate();
    },
    pagination: { onLoadMore: pages.loadMore, hasMore: pages.hasMore, pageSize: options.pageSize },
    offer: pages.offer,
  };
}
