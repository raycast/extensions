import { Action, ActionPanel, Color, Grid, Icon } from "@raycast/api";
import { useFoldersState } from "../hooks/useFoldersState";
import { t } from "../utils/i18n";
import { AppGrid } from "./AppGrid";
import { FolderForm } from "./FolderForm";

interface SlotFolderCommandProps {
  slot: number;
}

export function SlotFolderCommand({ slot }: SlotFolderCommandProps) {
  const { snapshot, folders, showShortcutHints, isLoading, error, revalidate } =
    useFoldersState({ prewarmIcons: true, prewarmDelayMs: 300 });
  const folder = folders.find((f) => f.slot === slot);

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
                target={<FolderForm onSaved={revalidate} defaultSlot={slot} />}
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
