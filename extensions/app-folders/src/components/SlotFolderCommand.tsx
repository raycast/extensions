import { Action, ActionPanel, Color, Grid, Icon } from "@raycast/api";
import { useCallback, useEffect, useState } from "react";
import { Folder } from "../types";
import { t } from "../utils/i18n";
import { prewarmFoldersIcons } from "../utils/iconExtractor";
import {
  getFolders,
  getFoldersSync,
  getShowShortcutHints,
  getShowShortcutHintsSync,
  revalidateStorageSnapshot,
} from "../utils/storage";
import { AppGrid } from "./AppGrid";
import { CreateFolderForm } from "./CreateFolderForm";

interface SlotFolderCommandProps {
  slot: number;
}

/**
 * Component for opening an app folder assigned to a specific shortcut slot.
 * Uses synchronous Cache mirror for instant Frame-1 rendering without loading-bar flash.
 */
export function SlotFolderCommand({ slot }: SlotFolderCommandProps) {
  const [folders, setFolders] = useState<Folder[] | null>(() =>
    getFoldersSync(),
  );
  const [showShortcutHints, setShowShortcutHintsState] = useState<boolean>(() =>
    getShowShortcutHintsSync(),
  );
  const [error, setError] = useState<Error | null>(null);

  const reloadState = useCallback(async () => {
    try {
      const [nextFolders, nextHints] = await Promise.all([
        getFolders(),
        getShowShortcutHints(),
      ]);
      setFolders(nextFolders);
      setShowShortcutHintsState(nextHints);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err : new Error(String(err)));
    }
  }, []);

  useEffect(() => {
    let isMounted = true;
    const targetFolder = folders?.find((f) => f.slot === slot);
    const prewarmTimer = targetFolder
      ? setTimeout(() => {
          if (isMounted) {
            void prewarmFoldersIcons([targetFolder]);
          }
        }, 300)
      : undefined;

    revalidateStorageSnapshot()
      .then((res) => {
        if (!isMounted) return;
        if (res.changed || folders === null) {
          setFolders(res.folders);
          setShowShortcutHintsState(res.showShortcutHints);
        }
        setError(null);
      })
      .catch((err) => {
        if (isMounted && folders === null) {
          setError(err instanceof Error ? err : new Error(String(err)));
        }
      });
    return () => {
      isMounted = false;
      if (prewarmTimer) clearTimeout(prewarmTimer);
    };
  }, []);

  if (folders === null && !error) {
    return <Grid isLoading={true} />;
  }

  if (error && folders === null) {
    return (
      <Grid searchBarPlaceholder={t.emptySlotTitle(slot)}>
        <Grid.EmptyView
          icon={{ source: Icon.ExclamationMark, tintColor: Color.Red }}
          title={t.loadFoldersErrorTitle}
          description={error.message || t.loadFoldersError}
          actions={
            <ActionPanel>
              <Action
                title={t.retry}
                icon={Icon.ArrowClockwise}
                onAction={reloadState}
              />
            </ActionPanel>
          }
        />
      </Grid>
    );
  }

  const folder = folders?.find((f) => f.slot === slot);

  if (!folder) {
    return (
      <Grid searchBarPlaceholder={t.emptySlotTitle(slot)}>
        <Grid.EmptyView
          icon={{ source: "glass_folder.png" }}
          title={t.emptySlotTitle(slot)}
          description={t.emptySlotDesc}
          actions={
            <ActionPanel>
              <Action.Push
                title={t.createSlotFolder(slot)}
                icon={Icon.Plus}
                target={
                  <CreateFolderForm
                    onFolderCreated={reloadState}
                    defaultSlot={slot}
                  />
                }
              />
            </ActionPanel>
          }
        />
      </Grid>
    );
  }

  return (
    <AppGrid
      folder={folder}
      initialAllFolders={folders ?? undefined}
      initialShowShortcutHints={showShortcutHints}
      onUpdateFolder={reloadState}
      isRoot={true}
    />
  );
}
