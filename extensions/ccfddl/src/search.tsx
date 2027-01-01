import { Action, ActionPanel, Icon, List, showToast, Toast } from "@raycast/api";
import { showFailureToast, useLocalStorage, usePromise } from "@raycast/utils";
import { useState } from "react";
import { CATALOG_URL, fetchCatalog, readCatalog, saveCatalog } from "./api";
import { FOLLOWED_KEY, seedCache, Series, seriesId } from "./followed";
import { ConferenceListItem } from "./list";
import { Item } from "./types";

export default function Command() {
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

  function refreshData() {
    if (isLoading) return;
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
      seedCache(item);
      await setFollowed([...followed, { path: item.path, title: item.title }]);
    }
  }

  const empty = catalog.items.length === 0;
  const failed = error && !isLoading;

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={isShowingDetail && !empty}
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
      {catalog.items.map((item) => (
        <ConferenceListItem
          key={seriesId(item)}
          item={item}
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
