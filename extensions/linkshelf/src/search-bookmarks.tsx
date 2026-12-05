import { ActionPanel, Icon, List } from "@raycast/api";
import { useCachedPromise, useCachedState } from "@raycast/utils";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAccessDenied, accountKey, loadFirstBookmarkPage, loadRemainingBookmarkPages } from "./services/api";
import type { Bookmark } from "./types";
import { BookmarkRow } from "./components/bookmark-row";
import {
  failureTitle,
  onLoadError,
  PreferencesList,
  RefreshAction,
  useCollections,
  WebAction,
} from "./components/library";
import { QuickSaveAction } from "./save-bookmark";

type FirstPage = Awaited<ReturnType<typeof loadFirstBookmarkPage>>;
type RemainingPages = { first: FirstPage; bookmarks: Bookmark[]; done: boolean; error?: Error };

export function BookmarkList({ account, group, name }: { account: string; group?: string; name?: string }) {
  const [search, setSearch] = useState("");
  const query = search.trim();
  const [collection, setCollection] = useState(group ?? "all");
  const [detail, setDetail] = useCachedState("show-details", false);
  const collections = useCollections(account);
  const abortable = useRef<AbortController | null>(null);
  const bookmarks = useCachedPromise(
    (key: string, query: string, filter: string) =>
      loadFirstBookmarkPage(key, query, filter, abortable.current?.signal),
    [account, query, collection],
    { abortable, keepPreviousData: true, execute: !!account, onError: onLoadError },
  );
  const denied = useAccessDenied(account);
  const first = bookmarks.data;
  const current = first?.search === query && first.collection === collection;
  const [remaining, setRemaining] = useState<RemainingPages>();

  // Fetch the rest independently of Raycast's end-of-list callback.
  useEffect(() => {
    if (denied || !current || !first?.next || bookmarks.isLoading || bookmarks.error) return;
    const controller = new AbortController();
    const loaded = new Map(first.bookmarks.map((bookmark) => [bookmark.id, bookmark]));
    const publish = (done: boolean, error?: Error) => {
      if (!controller.signal.aborted) {
        setRemaining({ first, bookmarks: [...loaded.values()], done, error });
      }
    };
    async function load(firstPage: FirstPage) {
      try {
        for await (const page of loadRemainingBookmarkPages(account, firstPage, controller.signal)) {
          for (const bookmark of page) loaded.set(bookmark.id, bookmark);
          publish(false);
        }
        publish(true);
      } catch (error) {
        if (controller.signal.aborted) return;
        const failure = error instanceof Error ? error : new Error("Could not load remaining bookmarks");
        publish(true, failure);
        await onLoadError(failure);
      }
    }
    void load(first);
    return () => controller.abort();
  }, [account, bookmarks.error, bookmarks.isLoading, current, denied, first]);

  const active = remaining?.first === first ? remaining : undefined;
  const loaded = active?.bookmarks ?? first?.bookmarks;
  const visible = useMemo(() => {
    if (current) return loaded ?? [];
    const needle = query.toLocaleLowerCase();
    return (
      loaded?.filter(
        (bookmark) =>
          (collection === "all" || bookmark.collection?.id === collection) &&
          [bookmark.title, bookmark.url, bookmark.description, ...bookmark.tags].some((text) =>
            text.toLocaleLowerCase().includes(needle),
          ),
      ) ?? []
    );
  }, [collection, current, loaded, query]);

  if (denied) return <PreferencesList />;
  function refresh() {
    bookmarks.revalidate();
    collections.revalidate();
  }
  const error = bookmarks.error ?? (current ? active?.error : undefined);
  const loadingBookmarks = bookmarks.isLoading || (!!current && !!first?.next && !active?.done && !error);
  const emptyTitle = error
    ? failureTitle(error)
    : search
      ? "No Matching Bookmarks"
      : collection === "all"
        ? "Your Library Is Empty"
        : "No Bookmarks in This Collection";
  return (
    <List
      navigationTitle={name}
      isLoading={loadingBookmarks || collections.isLoading}
      filtering={false}
      throttle
      isShowingDetail={detail && visible.length > 0}
      searchText={search}
      onSearchTextChange={(text) => setSearch(text.slice(0, 300))}
      searchBarPlaceholder="Search titles, URLs, descriptions, or tags"
      searchBarAccessory={
        !group ? (
          <List.Dropdown tooltip="Filter by Collection" value={collection} onChange={setCollection}>
            <List.Dropdown.Item value="all" title="All Bookmarks" icon={Icon.Bookmark} />
            {collections.data && collections.data.collections.length > 0 && (
              <List.Dropdown.Section title="Collections">
                {collections.data.collections.map((c) => (
                  <List.Dropdown.Item key={c.id} value={c.id} title={c.name} icon={Icon.Folder} />
                ))}
              </List.Dropdown.Section>
            )}
          </List.Dropdown>
        ) : undefined
      }
    >
      {visible.length ? (
        <List.Section title={error ? "Available Bookmarks" : undefined}>
          {visible.map((b) => (
            <BookmarkRow
              key={b.id}
              bookmark={b}
              account={account}
              detail={detail}
              toggle={() => setDetail(!detail)}
              refresh={refresh}
            />
          ))}
        </List.Section>
      ) : (
        !loadingBookmarks && (
          <List.EmptyView
            icon={error ? Icon.Cloud : search ? Icon.MagnifyingGlass : Icon.Bookmark}
            title={emptyTitle}
            description={
              error
                ? "Refresh to try again."
                : search
                  ? "Try another search or save a bookmark."
                  : "Save a link to find it here."
            }
            actions={
              <ActionPanel>
                <QuickSaveAction onSaved={refresh} collectionId={collection} />
                <RefreshAction refresh={refresh} />
                <WebAction />
              </ActionPanel>
            }
          />
        )
      )}
    </List>
  );
}
export default function SearchBookmarks() {
  const account = accountKey();
  return account ? <BookmarkList key={account} account={account} /> : <PreferencesList />;
}
