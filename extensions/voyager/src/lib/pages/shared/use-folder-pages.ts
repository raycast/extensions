import { useEffect, useRef, useState } from "react";
import {
  asFolderFailure,
  callBridge,
  type BridgeDeps,
  type BridgeFailure,
  type FolderFailure,
} from "$lib/voyager/bridge";
import { appendPage } from "$lib/voyager/browse";
import { observeSelection, type FileSelection } from "$lib/voyager/operations";
import { parseFolderPage, type FolderEntry } from "$lib/voyager/protocol";

const PAGE_SIZE = 64;

export type ListedEntry = FolderEntry & { fileSelection?: FileSelection };

type FolderState = {
  entries: ListedEntry[];
  directory?: FileSelection;
  cursor?: string;
  isLoading: boolean;
  failure?: BridgeFailure | FolderFailure;
  loaded: boolean;
};

/** Reads a folder in Voyager's order, one cursor page at a time. */
export function useFolderPages(path: string, deps: BridgeDeps, options: { onMissing?: () => void } = {}) {
  const [state, setState] = useState<FolderState>({ entries: [], isLoading: true, loaded: false });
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
    const directory = cursor === undefined ? await observeSelection(path) : undefined;
    if (request !== generation.current) return;
    const outcome = await callBridge("folder.list", { path, cursor }, parseFolderPage, deps);
    if (request !== generation.current) return;
    const page = outcome.kind === "ok" ? outcome.value : { items: [], cursor: undefined };
    const repeatedCursor = page.cursor !== undefined && loadedCursors.current.has(page.cursor);
    const failure = asFolderFailure(outcome) ?? (repeatedCursor ? { kind: "folder_load_failed" as const } : undefined);
    if (failure) {
      loading.current = false;
      setState((current) => ({ ...current, isLoading: false, failure, cursor: undefined }));
      if (failure.kind === "folder_missing") options.onMissing?.();
      return;
    }
    const entries = await Promise.all(
      page.items.map(async (entry) => ({ ...entry, fileSelection: await observeSelection(entry.path) })),
    );
    if (request !== generation.current) return;
    loading.current = false;
    setState((current) => ({
      entries: cursor === undefined ? entries : appendPage(current.entries, entries),
      directory: cursor === undefined ? directory : current.directory,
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

  const loadMore = () => {
    if (state.cursor !== undefined) void loadPageRef.current(state.cursor);
  };
  const pagination = { pageSize: PAGE_SIZE, hasMore: state.cursor !== undefined, onLoadMore: loadMore };
  return { ...state, reload, pagination };
}

// Raycast may never ask for another page if a filter hides all loaded rows.
export function useAutoLoadMore(cursor: string | undefined, loadMore: () => void) {
  const next = useRef(loadMore);
  next.current = loadMore;
  useEffect(() => {
    if (cursor !== undefined) next.current();
  }, [cursor]);
}
