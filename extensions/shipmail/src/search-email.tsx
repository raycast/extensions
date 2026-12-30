import { List } from "@raycast/api";
import { useEffect, useState, type ReactElement } from "react";

import { ListEmptyView } from "./components/list-empty-view";
import { LoadingView } from "./components/loading-view";
import { LoadMoreItem } from "./components/load-more-item";
import { MailboxDropdown } from "./components/mailbox-dropdown";
import { SessionGate } from "./components/session-gate";
import { ThreadRows } from "./components/thread-rows";
import { loadMoreSearch, SEARCH_PAGE_SIZE, searchMailboxes } from "./lib/inbox";
import type { ViewSession } from "./lib/session";
import { useThreadList } from "./lib/thread-list";

const DEBOUNCE_MS = 350;

function SearchList(props: List.Props): ReactElement {
  return <List {...props} filtering={false} searchBarPlaceholder="Search email" />;
}

function SearchEmail(props: {
  readonly session: ViewSession;
  readonly searchText: string;
  readonly onSearchTextChange: (text: string) => void;
}): ReactElement {
  const { session, searchText } = props;
  const [query, setQuery] = useState(searchText.trim());
  useEffect(() => {
    const timer = setTimeout(() => setQuery(searchText.trim()), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchText]);

  const list = useThreadList(session, {
    scope: "search",
    parts: ["search", query],
    pageSize: SEARCH_PAGE_SIZE,
    load: (mailboxes) => (query ? searchMailboxes(session, mailboxes, query) : Promise.resolve([])),
    loadMore: (chunks) => loadMoreSearch(session, chunks, query),
  });
  const { error } = list;

  return (
    <SearchList
      isLoading={list.isLoading}
      searchText={searchText}
      onSearchTextChange={props.onSearchTextChange}
      searchBarAccessory={<MailboxDropdown mailboxes={list.mailboxes} onChange={list.setFilter} />}
      pagination={list.pagination}
    >
      {query && list.isLoading ? (
        <LoadingView title="Searching your email…" />
      ) : (
        <ListEmptyView
          error={error}
          title={query ? "No email found" : "Search your email"}
          description={error?.message ?? (query ? "Try other words." : "Type a sender, subject or any word.")}
          permission="mail_read"
          command="search-email"
          session={session}
          onRetry={list.refresh}
        />
      )}
      <ThreadRows
        command="search-email"
        session={session}
        items={list.sections.inbox}
        showMailbox={list.showMailbox}
        onChanged={list.refresh}
      />
      {list.offer ? <LoadMoreItem reason={list.offer} onLoadMore={list.pagination.onLoadMore} /> : null}
    </SearchList>
  );
}

export default function Command(): ReactElement {
  const [searchText, setSearchText] = useState("");
  return (
    <SessionGate
      command="search-email"
      placeholder={<SearchList isLoading searchText={searchText} onSearchTextChange={setSearchText} />}
    >
      {(session) => <SearchEmail session={session} searchText={searchText} onSearchTextChange={setSearchText} />}
    </SessionGate>
  );
}
