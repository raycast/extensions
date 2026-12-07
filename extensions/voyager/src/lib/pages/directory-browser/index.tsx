import { Grid, Icon, List, useNavigation } from "@raycast/api";
import { dirname } from "node:path";
import { useEffect, useMemo, useRef, useState } from "react";
import type { EntryRowData } from "$lib/components/entry";
import { FailureView } from "$lib/components/shared/failure-view";
import {
  asFolderFailure,
  callBridge,
  homeDirectory,
  type BridgeFailure,
  type FolderFailure,
} from "$lib/voyager/bridge";
import { appendPage, displayPath, filterEntries, parseModifiedAt, trashLocation } from "$lib/voyager/browse";
import { observeSelection, type FileSelection } from "$lib/voyager/operations";
import { parseFolderPage, type FolderEntry } from "$lib/voyager/protocol";
import { ItemBrowserPresenter } from "../shared/item-browser";
import { useStoredViewMode } from "../shared/use-stored-view-mode";
import { EntryDetailPage } from "../entry-detail";
import { useVoyagerSession, VoyagerSessionProvider } from "../shared/voyager-session-context";
import type { DirectoryBrowserProps } from "./types";

const PAGE_SIZE = 64;

type ListedEntry = FolderEntry & { fileSelection?: FileSelection };

type FolderState = {
  entries: ListedEntry[];
  destinations?: { name: string; directory: FileSelection }[];
  cursor?: string;
  isLoading: boolean;
  failure?: BridgeFailure | FolderFailure;
  loaded: boolean;
};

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

/** A listed item already lives in this folder. Offer only its observed parent as a destination. */
async function mutationDestinations(path: string): Promise<NonNullable<FolderState["destinations"]>> {
  const parent = dirname(path);
  if (parent === path) return [];
  const directory = await observeSelection(parent);
  return directory?.stat.isDirectory() ? [{ name: "Parent Folder", directory }] : [];
}

/** Loads the direct children of one folder in Voyager order, page by page. */
export function DirectoryBrowser({ path, onMissing }: DirectoryBrowserProps) {
  const { pop } = useNavigation();
  const session = useVoyagerSession();
  const home = homeDirectory();
  const trash = trashLocation(path, home);
  const [state, setState] = useState<FolderState>({ entries: [], isLoading: true, loaded: false });
  const [searchText, setSearchText] = useState("");
  const [viewMode, setViewMode] = useStoredViewMode();
  const loading = useRef(false);
  const generation = useRef(0);
  const loadedCursors = useRef(new Set<string>());

  async function loadPage(cursor: string | undefined, reload = false) {
    if (loading.current && !reload) return;
    if (cursor === undefined) loadedCursors.current.clear();
    else if (loadedCursors.current.has(cursor)) return;
    else loadedCursors.current.add(cursor);
    const request = ++generation.current;
    loading.current = true;
    setState((current) => ({ ...current, isLoading: true }));
    const outcome = await callBridge("folder.list", { path, cursor }, parseFolderPage, session.deps);
    if (request !== generation.current) return;
    const page = outcome.kind === "ok" ? outcome.value : { items: [], cursor: undefined };
    const repeatedCursor = page.cursor !== undefined && loadedCursors.current.has(page.cursor);
    const failure = asFolderFailure(outcome) ?? (repeatedCursor ? { kind: "folder_load_failed" as const } : undefined);
    if (failure) {
      loading.current = false;
      setState((current) => ({ ...current, isLoading: false, failure, cursor: undefined }));
      if (failure.kind === "folder_missing") onMissing();
      return;
    }
    const [entries, destinations] = await Promise.all([
      Promise.all(page.items.map(async (entry) => ({ ...entry, fileSelection: await observeSelection(entry.path) }))),
      cursor === undefined ? mutationDestinations(path) : undefined,
    ]);
    if (request !== generation.current) return;
    loading.current = false;
    setState((current) => ({
      entries: cursor === undefined ? entries : appendPage(current.entries, entries),
      destinations: destinations ?? current.destinations,
      cursor: page.cursor,
      isLoading: false,
      loaded: true,
    }));
  }

  async function reload() {
    setState({ entries: [], isLoading: true, loaded: false });
    await loadPage(undefined, true);
  }

  const loadPageRef = useRef(loadPage);
  loadPageRef.current = loadPage;
  useEffect(() => {
    setState({ entries: [], isLoading: true, loaded: false });
    void loadPageRef.current(undefined, true);
    return () => {
      generation.current += 1;
      loading.current = false;
    };
  }, [path]);

  // Raycast may not request another page when filtering hides all loaded rows.
  const filterCursor = searchText.trim() ? state.cursor : undefined;
  useEffect(() => {
    if (filterCursor !== undefined) void loadPageRef.current(filterCursor);
  }, [filterCursor]);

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
    <EmptyView title="No Matching Items" icon={Icon.MagnifyingGlass} />
  ) : trash === "root" ? (
    <EmptyView title="Trash Is Empty" />
  ) : (
    <EmptyView title="Empty Folder" icon={Icon.Folder} />
  );

  return (
    <ItemBrowserPresenter
      sections={state.failure ? [] : [{ key: "items", entries: shown }]}
      isLoading={state.isLoading || filterCursor !== undefined}
      navigationTitle={trash === "root" ? "Trash" : displayPath(path, home)}
      searchBarPlaceholder={trash === "root" ? "Filter Trash" : "Filter this folder"}
      filtering={false}
      onSearchTextChange={setSearchText}
      pagination={{
        pageSize: PAGE_SIZE,
        hasMore: state.cursor !== undefined,
        onLoadMore: () => void loadPage(state.cursor),
      }}
      emptyView={emptyView}
      viewMode={viewMode}
      onViewModeChange={setViewMode}
      mutation={{
        destinations: state.destinations ?? [],
        canTrash: trash === undefined,
        onMutated: () => void reload(),
      }}
      createDirectoryTarget={(entry) =>
        entry.path ? (
          // Pushed screens do not inherit the parent context, so wrap again.
          <VoyagerSessionProvider>
            <DirectoryBrowser path={entry.path} onMissing={() => void reload()} />
          </VoyagerSessionProvider>
        ) : undefined
      }
      createDetailTarget={(entry) =>
        entry.path ? (
          <EntryDetailPage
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
