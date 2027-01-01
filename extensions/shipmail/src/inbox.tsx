import { List } from "@raycast/api";
import type { ReactElement } from "react";

import { ListEmptyView } from "./components/list-empty-view";
import { LoadingView } from "./components/loading-view";
import { LoadMoreItem } from "./components/load-more-item";
import { MailboxDropdown } from "./components/mailbox-dropdown";
import { SessionGate } from "./components/session-gate";
import { ThreadRows } from "./components/thread-rows";
import { loadInbox, loadMoreInbox, PAGE_SIZE } from "./lib/inbox";
import type { ViewSession } from "./lib/session";
import { useThreadList } from "./lib/thread-list";

function Inbox(props: { readonly session: ViewSession }): ReactElement {
  const { session } = props;
  const list = useThreadList(session, {
    scope: "inbox",
    parts: ["inbox"],
    pageSize: PAGE_SIZE,
    load: (mailboxes) => loadInbox(session, mailboxes),
    loadMore: (chunks) => loadMoreInbox(session, chunks),
  });
  const { error, sections } = list;
  const rows = { command: "inbox", session, showMailbox: list.showMailbox, onChanged: list.refresh } as const;

  return (
    <List
      isLoading={list.isLoading}
      searchBarPlaceholder="Filter conversations"
      searchBarAccessory={<MailboxDropdown mailboxes={list.mailboxes} onChange={list.setFilter} />}
      pagination={list.pagination}
    >
      {list.isLoading ? (
        <LoadingView title="Loading your Inbox…" />
      ) : (
        <ListEmptyView
          error={error}
          title={error ? "Could not load the Inbox" : "Inbox zero"}
          description={error?.message ?? "Nothing needs you right now."}
          permission="mail_read"
          command="inbox"
          session={session}
          onRetry={list.refresh}
        />
      )}
      <List.Section title="Needs You" subtitle={String(sections.needsYou.length)}>
        <ThreadRows {...rows} items={sections.needsYou} />
      </List.Section>
      <List.Section title="Inbox">
        <ThreadRows {...rows} items={sections.inbox} />
      </List.Section>
      {list.offer ? <LoadMoreItem reason={list.offer} onLoadMore={list.pagination.onLoadMore} /> : null}
    </List>
  );
}

export default function Command(): ReactElement {
  return <SessionGate command="inbox">{(session) => <Inbox session={session} />}</SessionGate>;
}
