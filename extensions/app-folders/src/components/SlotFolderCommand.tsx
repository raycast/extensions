import { Action, ActionPanel, Color, Grid, Icon } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect, useMemo } from "react";
import { t } from "../utils/i18n";
import { prewarmFoldersIcons } from "../utils/iconExtractor";
import {
  getFolders,
  getFoldersSync,
  getShowShortcutHints,
  getShowShortcutHintsSync,
} from "../utils/storage";
import { AppGrid } from "./AppGrid";
import { CreateFolderForm } from "./CreateFolderForm";

interface SlotFolderCommandProps {
  slot: number;
}

/**
 * Component for opening an app folder assigned to a specific shortcut slot.
 * Seeds useCachedPromise with synchronous Cache mirror for instant Frame-1 rendering.
 */
export function SlotFolderCommand({ slot }: SlotFolderCommandProps) {
  const initialSnapshot = useMemo(() => {
    const syncFolders = getFoldersSync();
    if (!syncFolders) return undefined;
    return {
      folders: syncFolders,
      showShortcutHints: getShowShortcutHintsSync(),
    };
  }, []);

  const {
    data: snapshot,
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(
    async () => {
      const [folders, showShortcutHints] = await Promise.all([
        getFolders(),
        getShowShortcutHints(),
      ]);
      return { folders, showShortcutHints };
    },
    [],
    {
      initialData: initialSnapshot,
      keepPreviousData: true,
    },
  );

  const folders = snapshot?.folders;
  const showShortcutHints = snapshot?.showShortcutHints ?? true;
  const folder = folders?.find((f) => f.slot === slot);

  useEffect(() => {
    if (!folder) return;
    const prewarmTimer = setTimeout(() => {
      void prewarmFoldersIcons([folder]);
    }, 300);
    return () => {
      clearTimeout(prewarmTimer);
    };
  }, [folder]);

  if (!snapshot && isLoading) {
    return <Grid isLoading={true} />;
  }

  if (error && !snapshot) {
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
                onAction={revalidate}
              />
            </ActionPanel>
          }
        />
      </Grid>
    );
  }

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
                    onFolderCreated={revalidate}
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
      initialAllFolders={folders}
      initialShowShortcutHints={showShortcutHints}
      onUpdateFolder={revalidate}
      isRoot={true}
    />
  );
}
