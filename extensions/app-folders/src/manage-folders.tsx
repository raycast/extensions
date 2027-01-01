import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Icon,
  Keyboard,
  List,
  showToast,
  Toast,
} from "@raycast/api";
import {
  createDeeplink,
  showFailureToast,
  useCachedPromise,
} from "@raycast/utils";
import { useEffect, useMemo, useState } from "react";
import { AddAppView, AddCustomAppForm } from "./components/AddAppView";
import { AddUrlForm } from "./components/AddUrlForm";
import { AppGrid } from "./components/AppGrid";
import { CreateFolderForm } from "./components/CreateFolderForm";
import { EditFolderForm } from "./components/EditFolderForm";
import { ImportBackupForm } from "./components/ImportBackupForm";
import { Folder } from "./types";
import { launchAllApps } from "./utils/apps";
import { t } from "./utils/i18n";
import {
  getFolderIconSource,
  prewarmFoldersIcons,
} from "./utils/iconExtractor";
import {
  countMissingItems,
  getItemType,
  getSortedFolderItems,
} from "./utils/itemHelpers";
import { IS_WINDOWS } from "./utils/platform";
import {
  forceQuitAllAppsInFolder,
  getRunningAppPaths,
  quitAllAppsInFolder,
} from "./utils/processControl";
import {
  deleteFolder,
  formatFolderTitle,
  getFoldersSync,
  getShowShortcutHintsSync,
  moveFolder,
  removeAllMissingItems,
  resetToDefaultFolders,
  revalidateStorageSnapshot,
} from "./utils/storage";

/**
 * Command for managing, reordering, and configuring app folders.
 */
export default function ManageFolders() {
  const [, setRenderVersion] = useState(0);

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
      const { folders, showShortcutHints } = await revalidateStorageSnapshot();
      return { folders, showShortcutHints };
    },
    [],
    {
      initialData: initialSnapshot,
      keepPreviousData: true,
    },
  );

  const folders = snapshot?.folders ?? [];
  const showShortcutHints = snapshot?.showShortcutHints ?? true;

  useEffect(() => {
    void getRunningAppPaths();
  }, []);

  useEffect(() => {
    if (folders.length === 0) return;
    let isMounted = true;
    prewarmFoldersIcons(folders).then((anyGenerated) => {
      if (anyGenerated && isMounted) {
        setRenderVersion((v) => v + 1);
      }
    });
    return () => {
      isMounted = false;
    };
  }, [folders]);

  async function handleDelete(folder: Folder) {
    const confirmed = await confirmAlert({
      title: t.deleteFolderConfirmTitle(folder.name),
      message: t.deleteFolderConfirmMessage,
      primaryAction: {
        title: t.delete,
        style: Alert.ActionStyle.Destructive,
      },
    });

    if (confirmed) {
      try {
        await deleteFolder(folder.id);
        await showToast({
          style: Toast.Style.Success,
          title: t.folderDeleted,
          message: `'${folder.name}'`,
        });
        await revalidate();
      } catch (err) {
        await showFailureToast(err, { title: t.errorTitle });
      }
    }
  }

  async function handleMoveFolder(folder: Folder, direction: "left" | "right") {
    try {
      await moveFolder(folder.id, direction);
      await revalidate();
    } catch (err) {
      await showFailureToast(err, { title: t.errorTitle });
    }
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

    if (confirmed) {
      try {
        await resetToDefaultFolders();
        await showToast({
          style: Toast.Style.Success,
          title: t.resetFoldersSuccessToast,
        });
        await revalidate();
      } catch (err) {
        await showFailureToast(err, { title: t.errorTitle });
      }
    }
  }

  const totalMissingCount = folders.reduce(
    (sum, f) => sum + countMissingItems(f),
    0,
  );

  async function handleCleanUpAllMissing() {
    const confirmed = await confirmAlert({
      title: t.cleanUpConfirmTitle,
      message: t.cleanUpConfirmMessage(totalMissingCount),
      primaryAction: {
        title: t.cleanUpMissingAll(totalMissingCount),
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;

    try {
      const removed = await removeAllMissingItems();
      await showToast({
        style: Toast.Style.Success,
        title: t.cleanUpSuccessToast(removed),
      });
      await revalidate();
    } catch (err) {
      await showFailureToast(err, { title: t.errorTitle });
    }
  }

  if (!snapshot && isLoading) {
    return <List isLoading={true} />;
  }

  if (error && !snapshot) {
    return (
      <List searchBarPlaceholder={t.searchFoldersPlaceholder}>
        <List.EmptyView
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
      </List>
    );
  }

  return (
    <List
      isLoading={!snapshot && isLoading}
      searchBarPlaceholder={t.searchFoldersPlaceholder}
    >
      {folders.length === 0 ? (
        <List.EmptyView
          icon={{ source: "glass_folder.png" }}
          title={t.emptyFoldersTitle}
          description={t.emptyFoldersDesc}
          actions={
            <ActionPanel>
              <Action.Push
                title={t.createFolder}
                icon={Icon.Plus}
                shortcut={Keyboard.Shortcut.Common.New}
                target={<CreateFolderForm onFolderCreated={revalidate} />}
              />
              <Action.Push
                title={t.importBackup}
                icon={Icon.Upload}
                target={<ImportBackupForm onImported={revalidate} />}
              />
            </ActionPanel>
          }
        />
      ) : (
        <List.Section title={`${t.allFoldersTitle} (${folders.length})`}>
          {folders.map((folder) => {
            const slotText = folder.slot ? t.slotN(folder.slot) : t.noSlot;
            const itemIcon = getFolderIconSource(folder);
            const itemTitle = formatFolderTitle(folder);
            const folderMissingCount = countMissingItems(folder);
            const hasAppItems = folder.apps.some(
              (a) => getItemType(a) === "app",
            );
            const folderQuicklink = createDeeplink({
              command: "open-app-folder",
              context: { folderId: folder.id },
            });
            const accessories: List.Item.Accessory[] = [];
            if (folderMissingCount > 0) {
              accessories.push({
                tag: {
                  value: t.missingCountBadge(folderMissingCount),
                  color: Color.Orange,
                },
                icon: Icon.Warning,
              });
            }
            accessories.push({ text: slotText });

            return (
              <List.Item
                key={folder.id}
                title={itemTitle}
                subtitle={t.appsCount(folder.apps.length)}
                keywords={[
                  folder.name,
                  ...folder.apps.map((a) => a.name),
                  ...folder.apps.flatMap((a) => a.keywords || []),
                ]}
                icon={itemIcon}
                accessories={accessories}
                actions={
                  <ActionPanel>
                    <ActionPanel.Section title={t.openSection}>
                      <Action.Push
                        title={t.openFolder}
                        icon={Icon.ArrowRight}
                        target={
                          <AppGrid
                            folder={folder}
                            initialAllFolders={folders}
                            initialShowShortcutHints={showShortcutHints}
                            onUpdateFolder={revalidate}
                          />
                        }
                      />
                      {folder.apps.length > 0 && (
                        <Action
                          title={t.openAllApps}
                          icon={Icon.Rocket}
                          shortcut={{
                            macOS: {
                              modifiers: ["cmd", "shift"],
                              key: "return",
                            },
                            Windows: {
                              modifiers: ["ctrl", "shift"],
                              key: "return",
                            },
                          }}
                          onAction={async () => {
                            await launchAllApps(
                              getSortedFolderItems(folder),
                              folder.name,
                              folder.id,
                            );
                            await revalidate();
                          }}
                        />
                      )}
                      {hasAppItems && (
                        <>
                          <Action
                            title={t.quitAllApps}
                            icon={Icon.XMarkCircleFilled}
                            style={Action.Style.Destructive}
                            shortcut={{
                              macOS: { modifiers: ["opt", "shift"], key: "q" },
                              Windows: {
                                modifiers: ["alt", "shift"],
                                key: "q",
                              },
                            }}
                            onAction={() =>
                              quitAllAppsInFolder(folder.apps, folder.name)
                            }
                          />
                          <Action
                            title={t.forceQuitAllApps}
                            icon={Icon.ExclamationMark}
                            style={Action.Style.Destructive}
                            onAction={() =>
                              forceQuitAllAppsInFolder(folder.apps, folder.name)
                            }
                          />
                        </>
                      )}
                    </ActionPanel.Section>

                    <ActionPanel.Section title={t.folderManagementSection}>
                      <Action.Push
                        title={t.createFolder}
                        icon={Icon.Plus}
                        shortcut={Keyboard.Shortcut.Common.New}
                        target={
                          <CreateFolderForm onFolderCreated={revalidate} />
                        }
                      />
                      <Action.Push
                        title={t.addApp}
                        icon={Icon.PlusCircle}
                        shortcut={{
                          macOS: { modifiers: ["cmd", "shift"], key: "a" },
                          Windows: { modifiers: ["ctrl", "shift"], key: "a" },
                        }}
                        target={
                          <AddAppView folder={folder} onAppAdded={revalidate} />
                        }
                      />
                      <Action.Push
                        title={t.addCustomAppAction}
                        icon={IS_WINDOWS ? Icon.Folder : Icon.Finder}
                        shortcut={Keyboard.Shortcut.Common.Open}
                        target={
                          <AddCustomAppForm
                            folder={folder}
                            onAppsAdded={revalidate}
                          />
                        }
                      />
                      <Action.Push
                        title={t.addUrlAction}
                        icon={Icon.Globe}
                        shortcut={{
                          macOS: { modifiers: ["cmd"], key: "u" },
                          Windows: { modifiers: ["ctrl"], key: "u" },
                        }}
                        target={
                          <AddUrlForm
                            folder={folder}
                            onItemAdded={revalidate}
                          />
                        }
                      />
                      <Action.CreateQuicklink
                        title={t.createFolderQuicklink}
                        icon={Icon.Link}
                        shortcut={{
                          macOS: { modifiers: ["cmd", "shift"], key: "l" },
                          Windows: { modifiers: ["ctrl", "shift"], key: "l" },
                        }}
                        quicklink={{
                          name: folder.name,
                          link: folderQuicklink,
                        }}
                      />
                      {totalMissingCount > 0 && (
                        <Action
                          title={t.cleanUpMissingAll(totalMissingCount)}
                          icon={Icon.Trash}
                          style={Action.Style.Destructive}
                          onAction={handleCleanUpAllMissing}
                        />
                      )}
                      <Action
                        title={t.moveUp}
                        icon={Icon.ArrowUp}
                        shortcut={Keyboard.Shortcut.Common.MoveUp}
                        onAction={() => handleMoveFolder(folder, "left")}
                      />
                      <Action
                        title={t.moveDown}
                        icon={Icon.ArrowDown}
                        shortcut={Keyboard.Shortcut.Common.MoveDown}
                        onAction={() => handleMoveFolder(folder, "right")}
                      />
                      <Action.Push
                        title={t.folderSettings}
                        icon={Icon.Pencil}
                        shortcut={Keyboard.Shortcut.Common.Edit}
                        target={
                          <EditFolderForm
                            folder={folder}
                            onUpdated={revalidate}
                          />
                        }
                      />
                      <Action
                        title={t.deleteFolder}
                        icon={Icon.Trash}
                        style={Action.Style.Destructive}
                        shortcut={Keyboard.Shortcut.Common.Remove}
                        onAction={() => handleDelete(folder)}
                      />
                    </ActionPanel.Section>

                    <ActionPanel.Section title={t.backupSection}>
                      <Action.CopyToClipboard
                        title={t.exportBackup}
                        icon={Icon.Download}
                        content={JSON.stringify(folders, null, 2)}
                        onCopy={() => {
                          showToast({
                            style: Toast.Style.Success,
                            title: t.exportSuccessTitle,
                            message: t.exportSuccessMessage(folders.length),
                          });
                        }}
                      />
                      <Action.Push
                        title={t.importBackup}
                        icon={Icon.Upload}
                        target={<ImportBackupForm onImported={revalidate} />}
                      />
                      <Action
                        title={t.resetFoldersAction}
                        icon={Icon.ArrowClockwise}
                        style={Action.Style.Destructive}
                        onAction={handleResetFolders}
                      />
                    </ActionPanel.Section>
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )}
    </List>
  );
}
