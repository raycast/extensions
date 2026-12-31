import { useCachedPromise } from "@raycast/utils";
import { useEffect, useMemo, useState } from "react";
import { Folder } from "../types";
import { prewarmFoldersIcons } from "../utils/iconExtractor";
import { getRunningAppPaths } from "../utils/processControl";
import {
  getFoldersSync,
  getShowShortcutHintsSync,
  revalidateStorageSnapshot,
} from "../utils/storage";

interface UseFoldersStateOptions {
  initialFolders?: Folder[];
  initialShowShortcutHints?: boolean;
  prewarmIcons?: boolean;
  prewarmDelayMs?: number;
  warmRunningApps?: boolean;
}

export function useFoldersState(options: UseFoldersStateOptions = {}) {
  const {
    initialFolders,
    initialShowShortcutHints,
    prewarmIcons = false,
    prewarmDelayMs = 0,
    warmRunningApps = false,
  } = options;
  const [renderVersion, setRenderVersion] = useState(0);

  const initialSnapshot = useMemo(() => {
    const syncFolders = initialFolders ?? getFoldersSync();
    if (!syncFolders) return undefined;
    return {
      folders: syncFolders,
      showShortcutHints: initialShowShortcutHints ?? getShowShortcutHintsSync(),
    };
  }, []);

  const {
    data: snapshot,
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(revalidateStorageSnapshot, [], {
    initialData: initialSnapshot,
    keepPreviousData: true,
  });

  const folders = snapshot?.folders ?? [];
  const showShortcutHints = snapshot?.showShortcutHints ?? true;

  useEffect(() => {
    if (warmRunningApps) {
      void getRunningAppPaths();
    }
  }, [warmRunningApps]);

  useEffect(() => {
    if (!prewarmIcons || folders.length === 0) return;
    let isMounted = true;
    const run = () => {
      void prewarmFoldersIcons(folders).then((anyGenerated) => {
        if (anyGenerated && isMounted) {
          setRenderVersion((v) => v + 1);
        }
      });
    };
    if (prewarmDelayMs > 0) {
      const timer = setTimeout(run, prewarmDelayMs);
      return () => {
        isMounted = false;
        clearTimeout(timer);
      };
    }
    run();
    return () => {
      isMounted = false;
    };
  }, [folders, prewarmIcons, prewarmDelayMs]);

  return {
    snapshot,
    folders,
    showShortcutHints,
    isLoading,
    error,
    revalidate,
    renderVersion,
  };
}
