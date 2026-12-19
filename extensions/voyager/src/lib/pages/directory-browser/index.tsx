import { Grid, Icon, List, useNavigation } from "@raycast/api";
import { useMemo, useState } from "react";
import type { EntryRowData } from "$lib/components/entry";
import { FailureView } from "$lib/components/shared/failure-view";
import { FolderActionPanel } from "$lib/components/shared/folder-actions";
import { homeDirectory } from "$lib/voyager/bridge";
import { displayPath, filterEntries, parseModifiedAt, trashLocation } from "$lib/voyager/browse";
import { useAutoLoadMore, useFolderPages, type ListedEntry } from "../shared/use-folder-pages";
import { ItemBrowserPresenter } from "../shared/item-browser";
import { useStoredViewMode } from "../shared/use-stored-view-mode";
import { EntryDetailPage } from "../entry-detail";
import { useVoyagerSession, VoyagerSessionProvider } from "../shared/voyager-session-context";
import type { DirectoryBrowserProps } from "./types";

function toEntryRowData(entry: ListedEntry): EntryRowData {
  return {
    id: entry.path,
    name: entry.name,
    kind: entry.kind,
    path: entry.path,
    fileSelection: entry.fileSelection,
    size: entry.size,
    modifiedAt: parseModifiedAt(entry.modifiedAt),
    isHidden: entry.isHidden,
    tags: entry.tags,
  };
}

/** Loads the direct children of one folder in Voyager order, page by page. */
export function DirectoryBrowser({ path, onMissing, focusPath, onParentChanged }: DirectoryBrowserProps) {
  const { pop } = useNavigation();
  const session = useVoyagerSession();
  const home = homeDirectory();
  const trash = trashLocation(path, home);
  const state = useFolderPages(path, session.deps, { onMissing });
  const { reload, pagination } = state;
  const [searchText, setSearchText] = useState("");
  const [viewMode, setViewMode] = useStoredViewMode();
  const [selection, setSelection] = useState(focusPath);
  const selectedItemId = selection && state.entries.some((entry) => entry.path === selection) ? selection : undefined;
  const filterCursor = searchText.trim() || (selection && !selectedItemId) ? state.cursor : undefined;
  useAutoLoadMore(filterCursor, pagination.onLoadMore);
  const mutation = {
    directory: trash === undefined && state.directory?.stat.isDirectory() ? state.directory : undefined,
    canTrash: trash === undefined,
    onMutated: (destination?: string) => {
      void reload();
      if (destination) onParentChanged?.(destination);
    },
  };
  const folderActions = mutation.directory ? (
    <FolderActionPanel directory={mutation.directory} onMutated={mutation.onMutated} />
  ) : undefined;

  const shown = useMemo(
    () => filterEntries(state.entries, searchText).map(toEntryRowData),
    [state.entries, searchText],
  );

  const EmptyView = viewMode === "grid" ? Grid.EmptyView : List.EmptyView;
  const emptyView = state.failure ? (
    <FailureView
      failure={state.failure}
      address={session.address}
      onRetry={() => void reload()}
      onGoBack={state.failure.kind === "folder_missing" ? pop : undefined}
      viewMode={viewMode}
    />
  ) : !state.loaded || filterCursor !== undefined ? null : state.entries.length > 0 ? (
    <EmptyView title="No Matching Items" icon={Icon.MagnifyingGlass} actions={folderActions} />
  ) : trash === "root" ? (
    <EmptyView title="Trash Is Empty" />
  ) : (
    <EmptyView title="Empty Folder" icon={Icon.Folder} actions={folderActions} />
  );

  return (
    <ItemBrowserPresenter
      sections={state.failure ? [] : [{ key: "items", entries: shown }]}
      isLoading={state.isLoading || filterCursor !== undefined}
      navigationTitle={trash === "root" ? "Trash" : displayPath(path, home)}
      searchBarPlaceholder={trash === "root" ? "Filter Trash" : "Filter this folder"}
      filtering={false}
      selectedItemId={selectedItemId}
      onSearchTextChange={(text) => {
        if (text) setSelection(undefined);
        setSearchText(text);
      }}
      pagination={pagination}
      emptyView={emptyView}
      viewMode={viewMode}
      onViewModeChange={setViewMode}
      mutation={mutation}
      createDirectoryTarget={(entry) =>
        entry.path ? (
          // Pushed screens do not inherit the parent context, so wrap again.
          <VoyagerSessionProvider>
            <DirectoryBrowser
              path={entry.path}
              onMissing={() => void reload()}
              onParentChanged={(destination) => {
                if (destination === path) void reload();
                else onParentChanged?.(destination);
              }}
            />
          </VoyagerSessionProvider>
        ) : undefined
      }
      createDetailTarget={(entry) =>
        entry.path ? (
          <EntryDetailPage
            onOpenInVoyager={() => entry.path && void session.openPath(entry.path, entry.kind)}
            deps={session.deps}
            entry={{
              name: entry.name,
              path: entry.path,
              kind: entry.kind,
              size: entry.size,
              modifiedAt: entry.modifiedAt,
              tags: entry.tags,
            }}
          />
        ) : undefined
      }
      onOpenInVoyager={(entry) => entry.path && void session.openPath(entry.path, entry.kind)}
    />
  );
}
