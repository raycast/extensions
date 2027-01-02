import { Action, ActionPanel, Icon, List, showToast, Toast } from "@raycast/api";
import { showFailureToast, useLocalStorage, usePromise } from "@raycast/utils";
import { useState } from "react";
import { useAcceptanceHistory } from "./acceptance";
import { CATALOG_URL, fetchCatalog, readCatalog, saveCatalog } from "./api";
import { nextDeadline } from "./deadlines";
import { defaults, filterMenu } from "./filters";
import { FOLLOWED_KEY, Series, seriesId } from "./followed";
import { ConferenceListItem } from "./list";
import { Item } from "./types";

export default function Command() {
  const [filters, setFilters] = useState(defaults);
  const [isShowingDetail, setIsShowingDetail] = useState(true);
  const [catalog, setCatalog] = useState(readCatalog);
  const [manual, setManual] = useState(false);
  const { isLoading, error, revalidate } = usePromise(fetchCatalog, [manual], {
    execute: manual || !catalog.fresh,
    onData(items) {
      setCatalog({ items, fresh: true });
      try {
        saveCatalog(items);
      } catch {
        void showFailureToast("Could not save the CCF-DDL catalog to the Raycast cache.", {
          title: "Conferences loaded but not saved",
        });
        return;
      }
      if (manual) void showToast({ style: Toast.Style.Success, title: `Loaded ${items.length} conferences` });
    },
    onError(error) {
      const diagnostic = `Search CCF Conferences\nGET ${CATALOG_URL}\n${error.message}`;
      void showFailureToast(diagnostic, {
        title: catalog.items.length ? "Refresh failed. Showing saved conferences." : "Could not load conferences",
        message: error.message,
      });
    },
  });

  const { historyFor, refreshHistory } = useAcceptanceHistory();

  function refreshData() {
    if (isLoading) return;
    void refreshHistory();
    if (manual) return revalidate();
    setManual(true);
  }

  const { value: followed, setValue: setFollowed } = useLocalStorage<Series[]>(FOLLOWED_KEY, []);
  const followedIds = new Set(followed?.map(seriesId));

  async function toggleFollow(item: Item) {
    if (!followed) return;
    if (followedIds.has(seriesId(item))) {
      await setFollowed(followed.filter((series) => seriesId(series) !== seriesId(item)));
    } else {
      await setFollowed([...followed, { path: item.path, title: item.title }]);
    }
  }

  const now = Date.now();
  const results = catalog.items
    .filter(
      (item) =>
        (!filters.area || item.sub === filters.area) &&
        (!filters.rank || item.rank.ccf === filters.rank) &&
        (!filters.followed || followedIds.has(seriesId(item))),
    )
    .map((item) => ({ item, next: nextDeadline(item.confs, now) }))
    .sort((a, b) => {
      if (!filters.byName) {
        const first = a.next?.time ?? Infinity;
        const second = b.next?.time ?? Infinity;
        if (first !== second) return first - second;
      }
      return a.item.title.localeCompare(b.item.title) || a.item.sub.localeCompare(b.item.sub);
    });

  const empty = catalog.items.length === 0;
  const failed = error && !isLoading;
  const noFollows = filters.followed && followed?.length === 0;

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={isShowingDetail && results.length > 0}
      searchBarAccessory={filterMenu(filters, setFilters)}
      searchBarPlaceholder="Search conferences..."
    >
      {/* Raycast hides EmptyView during loading when the search field is empty. */}
      {empty && isLoading && <List.Item icon={Icon.Clock} title="Loading conferences…" />}
      {empty && (
        <List.EmptyView
          icon={failed ? Icon.Warning : Icon.Calendar}
          title={failed ? "Could not load conferences" : "Loading conferences…"}
          description={failed ? error.message : undefined}
          actions={
            failed ? (
              <ActionPanel>
                <Action
                  title="Retry"
                  icon={Icon.RotateClockwise}
                  onAction={refreshData}
                  shortcut={{ modifiers: ["cmd"], key: "r" }}
                />
              </ActionPanel>
            ) : undefined
          }
        />
      )}
      {!empty && (
        <List.EmptyView
          icon={Icon.Filter}
          title={noFollows ? "No conferences followed" : "No matching conferences"}
          description={
            noFollows
              ? "Clear the filters and press ⌘⇧F to follow a conference."
              : "Try another search or clear the filters."
          }
          actions={
            <ActionPanel>
              <Action
                title="Clear Filters"
                icon={Icon.XMarkCircle}
                onAction={() => setFilters({ ...defaults, byName: filters.byName })}
              />
            </ActionPanel>
          }
        />
      )}
      {results.map(({ item, next }) => (
        <ConferenceListItem
          key={seriesId(item)}
          item={item}
          next={next}
          acceptanceHistory={historyFor(item.path)}
          isShowingDetail={isShowingDetail}
          setIsShowingDetail={setIsShowingDetail}
          onRefresh={refreshData}
          followed={followed && followedIds.has(seriesId(item))}
          onToggleFollow={() => toggleFollow(item)}
        />
      ))}
    </List>
  );
}
