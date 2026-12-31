import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Icon,
  Keyboard,
  showToast,
  Toast,
} from "@raycast/api";
import { createDeeplink, showFailureToast } from "@raycast/utils";
import { ReactNode } from "react";
import { Folder } from "../types";
import { launchAllApps } from "../utils/apps";
import { useExclusiveAction } from "../utils/formHelpers";
import { t } from "../utils/i18n";
import { getSortedFolderItems } from "../utils/itemHelpers";
import { IS_WINDOWS } from "../utils/platform";
import {
  forceQuitAllAppsInFolder,
  quitAllAppsInFolder,
} from "../utils/processControl";
import { SHORTCUTS } from "../utils/shortcuts";
import {
  deleteFolder,
  duplicateFolder,
  moveFolder,
  removeAllMissingItems,
  removeMissingItemsFromFolder,
  resetToDefaultFolders,
  setShowShortcutHints,
} from "../utils/storage";
import { AddAppView, AddCustomAppForm } from "./AddAppView";
import { AddUrlForm } from "./AddUrlForm";
import { CreateFromRunningForm } from "./CreateFromRunningForm";
import { ExportBackupForm } from "./ExportBackupForm";
import { FolderForm } from "./FolderForm";
import { ImportBackupForm } from "./ImportBackupForm";

export function ReorderActions({
  layout,
  onMove,
}: {
  layout: "grid" | "list";
  onMove: (direction: "left" | "right") => unknown | Promise<unknown>;
}) {
  if (layout === "list") {
    return (
      <>
        <Action
          title={t.moveUp}
          icon={Icon.ArrowUp}
          shortcut={Keyboard.Shortcut.Common.MoveUp}
          onAction={() => onMove("left")}
        />
        <Action
          title={t.moveDown}
          icon={Icon.ArrowDown}
          shortcut={Keyboard.Shortcut.Common.MoveDown}
          onAction={() => onMove("right")}
        />
      </>
    );
  }
  return (
    <>
      <Action
        title={t.moveLeft}
        icon={Icon.ArrowLeft}
        shortcut={SHORTCUTS.moveLeft}
        onAction={() => onMove("left")}
      />
      <Action
        title={t.moveRight}
        icon={Icon.ArrowRight}
        shortcut={SHORTCUTS.moveRight}
        onAction={() => onMove("right")}
      />
    </>
  );
}

export function useFolderMutations(
  showShortcutHints: boolean,
  revalidate: () => unknown | Promise<unknown>,
) {
  const runExclusive = useExclusiveAction();

  async function handleDeleteFolder(folder: Folder) {
    const confirmed = await confirmAlert({
      title: t.deleteFolderConfirmTitle(folder.name),
      message: t.deleteFolderConfirmMessage,
      primaryAction: { title: t.delete, style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    await runExclusive(async () => {
      await deleteFolder(folder.id);
      await showToast({
        style: Toast.Style.Success,
        title: t.folderDeleted,
        message: `'${folder.name}'`,
      });
      await revalidate();
    });
  }

  async function handleMoveFolder(folder: Folder, direction: "left" | "right") {
    try {
      await moveFolder(folder.id, direction);
      await revalidate();
    } catch (err) {
      await showFailureToast(err, { title: t.errorTitle });
    }
  }

  function handleDuplicateFolder(folder: Folder) {
    return runExclusive(async () => {
      const copy = await duplicateFolder(folder.id);
      if (copy) {
        await showToast({
          style: Toast.Style.Success,
          title: t.folderDuplicatedTitle,
          message: t.folderDuplicatedMessage(copy.name),
        });
        await revalidate();
      }
    });
  }

  async function handleResetFolders() {
    const confirmed = await confirmAlert({
      title: t.resetFoldersConfirmTitle,
      message: t.resetFoldersConfirmMessage,
      primaryAction: {
        title: t.resetFoldersAction,
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;
    await runExclusive(async () => {
      await resetToDefaultFolders();
      await showToast({
        style: Toast.Style.Success,
        title: t.resetFoldersSuccessToast,
      });
      await revalidate();
    });
  }

  async function handleCleanUpMissing(count: number, folderId?: string) {
    const label = folderId
      ? t.cleanUpMissingFolder(count)
      : t.cleanUpMissingAll(count);
    const confirmed = await confirmAlert({
      title: t.cleanUpConfirmTitle,
      message: t.cleanUpConfirmMessage(count),
      primaryAction: { title: label, style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    await runExclusive(async () => {
      const removed = folderId
        ? await removeMissingItemsFromFolder(folderId)
        : await removeAllMissingItems();
      await showToast({
        style: Toast.Style.Success,
        title: t.cleanUpSuccessToast(removed),
      });
      await revalidate();
    });
  }

  async function handleToggleShortcutHints() {
    try {
      const next = !showShortcutHints;
      await setShowShortcutHints(next);
      await revalidate();
      await showToast({
        style: Toast.Style.Success,
        title: next
          ? t.shortcutHintsEnabledToast
          : t.shortcutHintsDisabledToast,
      });
    } catch (err) {
      await showFailureToast(err, { title: t.errorTitle });
    }
  }

  return {
    handleDeleteFolder,
    handleMoveFolder,
    handleDuplicateFolder,
    handleResetFolders,
    handleCleanUpMissing,
    handleToggleShortcutHints,
  };
}

export function FoldersEmptyActions({
  onChanged,
}: {
  onChanged: () => unknown | Promise<unknown>;
}) {
  return (
    <ActionPanel>
      <Action.Push
        title={t.createFolder}
        icon={Icon.Plus}
        shortcut={Keyboard.Shortcut.Common.New}
        target={<FolderForm onSaved={onChanged} />}
      />
      <Action.Push
        title={t.createFromRunningApps}
        icon={Icon.AppWindowList}
        shortcut={SHORTCUTS.createFromRunning}
        target={<CreateFromRunningForm onFolderCreated={onChanged} />}
      />
      <Action.Push
        title={t.importBackupFileOrJson}
        icon={Icon.Upload}
        target={<ImportBackupForm onImported={onChanged} />}
      />
    </ActionPanel>
  );
}

interface FolderOpenSectionProps {
  folder: Folder;
  hasAppItems: boolean;
  openTarget: ReactNode;
  onLaunched: () => unknown | Promise<unknown>;
}

export function FolderOpenSection({
  folder,
  hasAppItems,
  openTarget,
  onLaunched,
}: FolderOpenSectionProps) {
  return (
    <ActionPanel.Section title={t.openSection}>
      <Action.Push
        title={t.openFolder}
        icon={Icon.ArrowRight}
        target={openTarget}
      />
      {folder.apps.length > 0 && (
        <Action
          title={t.openAllApps}
          icon={Icon.Rocket}
          shortcut={SHORTCUTS.openAll}
          onAction={async () => {
            await launchAllApps(
              getSortedFolderItems(folder),
              folder.name,
              folder.id,
            );
            await onLaunched();
          }}
        />
      )}
      {hasAppItems && (
        <>
          <Action
            title={t.quitAllApps}
            icon={Icon.XMarkCircleFilled}
            style={Action.Style.Destructive}
            shortcut={SHORTCUTS.quitAll}
            onAction={() => quitAllAppsInFolder(folder.apps, folder.name)}
          />
          <Action
            title={t.forceQuitAllApps}
            icon={Icon.ExclamationMark}
            style={Action.Style.Destructive}
            onAction={() => forceQuitAllAppsInFolder(folder.apps, folder.name)}
          />
        </>
      )}
    </ActionPanel.Section>
  );
}

interface FolderManagementSectionProps {
  folder: Folder;
  totalFolders: number;
  layout: "grid" | "list";
  missingCount: number;
  cleanUpAll?: boolean;
  onChanged: () => unknown | Promise<unknown>;
  onDuplicate: () => unknown | Promise<unknown>;
  onMove: (direction: "left" | "right") => unknown | Promise<unknown>;
  onDelete: () => unknown | Promise<unknown>;
  onCleanUp: () => unknown | Promise<unknown>;
}

export function FolderManagementSection({
  folder,
  totalFolders,
  layout,
  missingCount,
  cleanUpAll = false,
  onChanged,
  onDuplicate,
  onMove,
  onDelete,
  onCleanUp,
}: FolderManagementSectionProps) {
  const folderQuicklink = createDeeplink({
    command: "open-app-folder",
    context: { folderId: folder.id },
  });

  return (
    <ActionPanel.Section title={t.folderManagementSection}>
      <Action.Push
        title={t.createFolder}
        icon={Icon.Plus}
        shortcut={Keyboard.Shortcut.Common.New}
        target={<FolderForm onSaved={onChanged} />}
      />
      <Action.Push
        title={t.createFromRunningApps}
        icon={Icon.AppWindowList}
        shortcut={SHORTCUTS.createFromRunning}
        target={<CreateFromRunningForm onFolderCreated={onChanged} />}
      />
      <Action
        title={t.duplicateFolder}
        icon={Icon.Duplicate}
        shortcut={SHORTCUTS.duplicateFolder}
        onAction={onDuplicate}
      />
      <Action.Push
        title={t.addApp}
        icon={Icon.PlusCircle}
        shortcut={SHORTCUTS.addApps}
        target={<AddAppView folder={folder} onAppAdded={onChanged} />}
      />
      <Action.Push
        title={t.addCustomAppAction}
        icon={IS_WINDOWS ? Icon.Folder : Icon.Finder}
        shortcut={Keyboard.Shortcut.Common.Open}
        target={<AddCustomAppForm folder={folder} onAppsAdded={onChanged} />}
      />
      <Action.Push
        title={t.addUrlAction}
        icon={Icon.Globe}
        shortcut={SHORTCUTS.addUrl}
        target={<AddUrlForm folder={folder} onItemAdded={onChanged} />}
      />
      <Action.CreateQuicklink
        title={t.createFolderQuicklink}
        icon={Icon.Link}
        shortcut={SHORTCUTS.createQuicklink}
        quicklink={{ name: folder.name, link: folderQuicklink }}
      />
      {missingCount > 0 && (
        <Action
          title={
            cleanUpAll
              ? t.cleanUpMissingAll(missingCount)
              : t.cleanUpMissingFolder(missingCount)
          }
          icon={Icon.Trash}
          style={Action.Style.Destructive}
          onAction={onCleanUp}
        />
      )}
      {totalFolders > 1 && <ReorderActions layout={layout} onMove={onMove} />}
      <Action.Push
        title={t.folderSettings}
        icon={Icon.Pencil}
        shortcut={Keyboard.Shortcut.Common.Edit}
        target={<FolderForm folder={folder} onSaved={onChanged} />}
      />
      <Action
        title={t.deleteFolder}
        icon={Icon.Trash}
        style={Action.Style.Destructive}
        shortcut={Keyboard.Shortcut.Common.Remove}
        onAction={onDelete}
      />
    </ActionPanel.Section>
  );
}

export function FolderBackupSection({
  folders,
  onImported,
  onReset,
}: {
  folders: Folder[];
  onImported: () => unknown | Promise<unknown>;
  onReset: () => unknown | Promise<unknown>;
}) {
  return (
    <ActionPanel.Section title={t.backupSection}>
      <Action.CopyToClipboard
        title={t.exportBackup}
        icon={Icon.Download}
        content={JSON.stringify(folders, null, 2)}
        onCopy={() => {
          void showToast({
            style: Toast.Style.Success,
            title: t.exportSuccessTitle,
            message: t.exportSuccessMessage(folders.length),
          });
        }}
      />
      <Action.Push
        title={t.exportBackupToFile}
        icon={Icon.SaveDocument}
        target={<ExportBackupForm folders={folders} />}
      />
      <Action.Push
        title={t.importBackupFileOrJson}
        icon={Icon.Upload}
        target={<ImportBackupForm onImported={onImported} />}
      />
      <Action
        title={t.resetFoldersAction}
        icon={Icon.ArrowClockwise}
        style={Action.Style.Destructive}
        onAction={onReset}
      />
    </ActionPanel.Section>
  );
}
