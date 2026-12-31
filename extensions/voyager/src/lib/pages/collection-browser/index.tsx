import { Action, ActionPanel, Icon, List, useNavigation } from "@raycast/api";
import { dirname, isAbsolute } from "node:path";
import { useCallback, useEffect, useRef, useState } from "react";
import { EntryList } from "$lib/components/entry";
import { FailureView } from "$lib/components/shared/failure-view";
import { useBridgeQuery } from "$lib/use-voyager";
import { asFailure, homeDirectory } from "$lib/voyager/bridge";
import { displayPath, filterEntries, parseModifiedAt } from "$lib/voyager/browse";
import {
  appendCollectionPage,
  loadCollectionPage,
  refreshCollectionPage,
  shouldApplyCollectionRefresh,
  type CollectionPage,
} from "$lib/voyager/collection";
import type { CatalogItem } from "$lib/voyager/protocol";
import { DirectoryBrowser } from "../directory-browser";
import { EntryDetailPage } from "../entry-detail";
import { showOpenFailed, useVoyagerSession, VoyagerSessionProvider } from "../shared/voyager-session-context";

const PAGE_SIZE = 64;
const REFRESH_INTERVAL_MS = 3_000;

/** Displays the results Voyager evaluated for one pinned collection. */
export function CollectionBrowser({ collection, onMissing }: { collection: CatalogItem; onMissing: () => void }) {
  const { pop } = useNavigation();
  const { address, deps, openPath, openPinned } = useVoyagerSession();
  const { targetToken, title } = collection;
  const query = useBridgeQuery<CollectionPage>(() => loadCollectionPage(deps, targetToken));
  const { setOutcome } = query;
  const [searchText, setSearchText] = useState("");
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const pendingPage = useRef<symbol | undefined>(undefined);
  const requestedCursor = useRef<string | undefined>(undefined);
  const page = query.outcome?.kind === "ok" ? query.outcome.value : undefined;
  const outcomeKind = query.outcome?.kind;
  const failure = asFailure(query.outcome);

  useEffect(() => {
    return () => {
      pendingPage.current = undefined;
    };
  }, []);
  useEffect(() => {
    if (outcomeKind === "target_missing" || outcomeKind === "stale_target") onMissing();
  }, [onMissing, outcomeKind]);

  const loadMore = useCallback(async () => {
    if (!page?.cursor || pendingPage.current || requestedCursor.current === page.cursor) return;
    const request = Symbol();
    pendingPage.current = request;
    requestedCursor.current = page.cursor;
    setIsLoadingMore(true);
    const outcome = await loadCollectionPage(deps, targetToken, page.cursor);
    if (pendingPage.current !== request) return;
    pendingPage.current = undefined;
    setIsLoadingMore(false);
    setOutcome(appendCollectionPage(page, outcome));
  }, [deps, page, setOutcome, targetToken]);

  // A filter should consider the whole collection, even if no item on the loaded pages matches.
  useEffect(() => {
    if (searchText.trim()) void loadMore();
  }, [loadMore, searchText]);

  useEffect(() => {
    if (!page?.refreshPending || query.isLoading || isLoadingMore) return;
    const currentPage = page;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      timer = setTimeout(() => void refresh(), REFRESH_INTERVAL_MS);
    };

    async function refresh() {
      const next = await refreshCollectionPage(deps, targetToken, currentPage.items.length, controller.signal);
      if (controller.signal.aborted) return;
      if (pendingPage.current || !shouldApplyCollectionRefresh(currentPage, next)) {
        schedule();
        return;
      }
      requestedCursor.current = undefined;
      setOutcome(next);
    }

    schedule();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [deps, isLoadingMore, page, query.isLoading, setOutcome, targetToken]);

  function retry() {
    requestedCursor.current = undefined;
    query.reload();
  }

  async function openCollection() {
    const decision = await openPinned(targetToken);
    if (decision.kind === "target_missing" || decision.kind === "stale_target") {
      onMissing();
    } else if (
      decision.kind !== "opened" &&
      decision.kind !== "open_failed" &&
      decision.kind !== "failed" &&
      decision.kind !== "timed_out"
    ) {
      await showOpenFailed();
    }
  }

  function openAction() {
    return <Action title="Open in Voyager" icon={Icon.Window} onAction={openCollection} />;
  }

  const items = page ? filterEntries(page.items, searchText) : [];
  const emptyView =
    outcomeKind === "empty" ? (
      <List.EmptyView title="Empty Collection" actions={<ActionPanel>{openAction()}</ActionPanel>} />
    ) : outcomeKind === "target_missing" ? (
      <List.EmptyView title="Collection Is No Longer Available" description="Go back and choose a collection again." />
    ) : outcomeKind === "stale_target" ? (
      <List.EmptyView
        title="Choose the Collection Again"
        actions={
          <ActionPanel>
            <Action title="Go Back" onAction={pop} />
          </ActionPanel>
        }
      />
    ) : outcomeKind === "update_app" ? (
      <List.EmptyView
        title="Update Voyager"
        description="Update Voyager to browse this collection in Raycast."
        actions={<ActionPanel>{openAction()}</ActionPanel>}
      />
    ) : outcomeKind === "open_failed" || outcomeKind === "failed" ? (
      <List.EmptyView
        title="Couldn't Load This Collection"
        description="Try again or open the collection in Voyager."
        actions={
          <ActionPanel>
            <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={retry} />
            {openAction()}
          </ActionPanel>
        }
      />
    ) : failure ? (
      <FailureView failure={failure} address={address} onRetry={retry} />
    ) : page && !page.refreshPending && !page.cursor && items.length === 0 ? (
      <List.EmptyView title="No Matching Items" />
    ) : null;

  return (
    <List
      navigationTitle={title}
      searchBarPlaceholder="Filter collection items"
      filtering={false}
      onSearchTextChange={setSearchText}
      isLoading={query.isLoading || isLoadingMore || page?.refreshPending === true}
      pagination={{ pageSize: PAGE_SIZE, hasMore: page?.cursor !== undefined, onLoadMore: () => void loadMore() }}
    >
      {emptyView}
      {items.map((item, index) => {
        const containingFolder =
          isAbsolute(item.path) && dirname(item.path) !== item.path ? (
            <VoyagerSessionProvider>
              <DirectoryBrowser path={dirname(item.path)} focusPath={item.path} onMissing={retry} />
            </VoyagerSessionProvider>
          ) : undefined;
        return (
          <EntryList.BrowseRow
            key={`${item.path}:${index}`}
            subtitle={displayPath(dirname(item.path), homeDirectory())}
            entry={{
              id: `${item.path}:${index}`,
              name: item.name,
              path: item.path,
              kind: item.kind,
              icon: item.kind === "folder" ? Icon.Folder : Icon.Document,
            }}
            containingFolder={containingFolder}
            target={
              item.kind === "folder" ? (
                <VoyagerSessionProvider>
                  <DirectoryBrowser path={item.path} onMissing={retry} />
                </VoyagerSessionProvider>
              ) : undefined
            }
            detailTarget={
              <EntryDetailPage
                onOpenInVoyager={() => void openPath(item.path, item.kind)}
                deps={deps}
                containingFolder={containingFolder}
                entry={{ ...item, modifiedAt: parseModifiedAt(item.modifiedAt) }}
              />
            }
            onOpenInVoyager={() => void openPath(item.path, item.kind)}
          />
        );
      })}
    </List>
  );
}
