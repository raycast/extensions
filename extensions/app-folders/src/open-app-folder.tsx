import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Grid,
  Icon,
  Keyboard,
  LaunchProps,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import {
  createDeeplink,
  showFailureToast,
  useCachedPromise,
} from "@raycast/utils";
import { useEffect, useMemo, useRef, useState } from "react";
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
  removeMissingItemsFromFolder,
  resetToDefaultFolders,
  revalidateStorageSnapshot,
  setShowShortcutHints,
} from "./utils/storage";

/**
 * All App Folders main dashboard command.
 */
export default function Command(
  props: LaunchProps<{ launchContext?: { folderId?: string } }>,
) {
  const { push } = useNavigation();
  const [renderVersion, setRenderVersion] = useState(0);
  const hasPushedContextRef = useRef(false);

  const initialDashboard = useMemo(() => {
    const syncFolders = getFoldersSync();
    if (!syncFolders) return undefined;
    return {
      folders: syncFolders,
      showShortcutHints: getShowShortcutHintsSync(),
    };
  }, []);

  const {
    data: dashboardData,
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
      initialData: initialDashboard,
      keepPreviousData: true,
    },
  );

  const visibleFolders = dashboardData?.folders ?? [];
  const showShortcutHints = dashboardData?.showShortcutHints ?? true;
  const quickOpenFolders = useMemo(
    () => visibleFolders.slice(0, 9),
    [visibleFolders],
  );

  useEffect(() => {
    void getRunningAppPaths();
  }, []);

  useEffect(() => {
    const targetId = props.launchContext?.folderId;
    if (
      !targetId ||
      hasPushedContextRef.current ||
      isLoading ||
      !dashboardData
    ) {
      return;
    }
    hasPushedContextRef.current = true;
    const contextTarget = dashboardData.folders.find((f) => f.id === targetId);
    if (contextTarget) {
      push(
        <AppGrid
          folder={contextTarget}
          initialAllFolders={dashboardData.folders}
          initialShowShortcutHints={dashboardData.showShortcutHints}
          onUpdateFolder={revalidate}
        />,
      );
    } else {
      void showToast({
        style: Toast.Style.Failure,
        title: t.folderNotFoundTitle,
      });
    }
  }, [
    props.launchContext?.folderId,
    isLoading,
    dashboardData,
    push,
    revalidate,
  ]);

  useEffect(() => {
    if (visibleFolders.length === 0) return;
    let isMounted = true;
    prewarmFoldersIcons(visibleFolders).then((anyGenerated) => {
      if (anyGenerated && isMounted) {
        setRenderVersion((v) => v + 1);
      }
    });
    return () => {
      isMounted = false;
    };
  }, [visibleFolders]);

  const folderViewModels = useMemo(
    () =>
      visibleFolders.map((folder, idx) => ({
        folder,
        previewIcon: getFolderIconSource(folder),
        folderTitle: formatFolderTitle(folder),
        shortcutHint:
          showShortcutHints && idx < 9 ? t.quickSlotBadge(idx + 1) : undefined,
        folderMissingCount: countMissingItems(folder),
        hasAppItems: folder.apps.some((a) => getItemType(a) === "app"),
        folderQuicklink: createDeeplink({
          command: "open-app-folder",
          context: { folderId: folder.id },
        }),
        searchKeywords: [
          folder.name,
          ...folder.apps.map((a) => a.name),
          ...folder.apps.flatMap((a) => a.keywords || []),
        ],
      })),
    [visibleFolders, showShortcutHints, renderVersion],
  );

  async function handleDeleteFolder(folder: Folder) {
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

  if (!dashboardData && isLoading) {
    return <Grid isLoading={true} />;
  }

  if (error && !dashboardData) {
    return (
      <Grid searchBarPlaceholder={t.searchFoldersPlaceholder}>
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

  async function handleCleanUpFolderMissing(folder: Folder, count: number) {
    const confirmed = await confirmAlert({
      title: t.cleanUpConfirmTitle,
      message: t.cleanUpConfirmMessage(count),
      primaryAction: {
        title: t.cleanUpMissingFolder(count),
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;

    try {
      const removed = await removeMissingItemsFromFolder(folder.id);
      await showToast({
        style: Toast.Style.Success,
        title: t.cleanUpSuccessToast(removed),
      });
      await revalidate();
    } catch (err) {
      await showFailureToast(err, { title: t.errorTitle });
    }
  }

  return (
    <Grid
      isLoading={!dashboardData && isLoading}
      columns={6}
      aspectRatio="1"
      fit={Grid.Fit.Contain}
      inset={Grid.Inset.Small}
      searchBarPlaceholder={t.searchFoldersPlaceholder}
    >
      {visibleFolders.length === 0 ? (
        <Grid.EmptyView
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
        <Grid.Section title={`${t.allFoldersTitle} (${visibleFolders.length})`}>
          {folderViewModels.map(
            ({
              folder,
              previewIcon,
              folderTitle,
              shortcutHint,
              folderMissingCount,
              hasAppItems,
              folderQuicklink,
              searchKeywords,
            }) => {
              return (
                <Grid.Item
                  key={folder.id}
                  title={folderTitle}
                  subtitle={shortcutHint}
                  keywords={searchKeywords}
                  content={previewIcon}
                  accessory={
                    folderMissingCount > 0
                      ? {
                          icon: {
                            source: Icon.ExclamationMark,
                            tintColor: Color.Orange,
                          },
                          tooltip: t.missingCountBadge(folderMissingCount),
                        }
                      : undefined
                  }
                  actions={
                    <ActionPanel>
                      <ActionPanel.Section title={t.openSection}>
                        <Action.Push
                          title={t.openFolder}
                          icon={Icon.ArrowRight}
                          target={
                            <AppGrid
                              folder={folder}
                              initialAllFolders={visibleFolders}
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
                                macOS: {
                                  modifiers: ["opt", "shift"],
                                  key: "q",
                                },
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
                                forceQuitAllAppsInFolder(
                                  folder.apps,
                                  folder.name,
                                )
                              }
                            />
                          </>
                        )}
                      </ActionPanel.Section>

                      <ActionPanel.Section title={t.quickOpenSection}>
                        {quickOpenFolders.map((targetFolder, idx) => (
                          <Action.Push
                            key={`quick_open_${targetFolder.id}`}
                            title={formatFolderTitle(targetFolder)}
                            icon={Icon.ArrowRight}
                            shortcut={{
                              macOS: {
                                modifiers: ["cmd"],
                                key: `${idx + 1}` as Keyboard.KeyEquivalent,
                              },
                              Windows: {
                                modifiers: ["ctrl"],
                                key: `${idx + 1}` as Keyboard.KeyEquivalent,
                              },
                            }}
                            target={
                              <AppGrid
                                folder={targetFolder}
                                initialAllFolders={visibleFolders}
                                initialShowShortcutHints={showShortcutHints}
                                onUpdateFolder={revalidate}
                              />
                            }
                          />
                        ))}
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
                            Windows: {
                              modifiers: ["ctrl", "shift"],
                              key: "a",
                            },
                          }}
                          target={
                            <AddAppView
                              folder={folder}
                              onAppAdded={revalidate}
                            />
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
                            Windows: {
                              modifiers: ["ctrl", "shift"],
                              key: "l",
                            },
                          }}
                          quicklink={{
                            name: folder.name,
                            link: folderQuicklink,
                          }}
                        />
                        {folderMissingCount > 0 && (
                          <Action
                            title={t.cleanUpMissingFolder(folderMissingCount)}
                            icon={Icon.Trash}
                            style={Action.Style.Destructive}
                            onAction={() =>
                              handleCleanUpFolderMissing(
                                folder,
                                folderMissingCount,
                              )
                            }
                          />
                        )}
                        <Action
                          title={t.moveLeft}
                          icon={Icon.ArrowLeft}
                          shortcut={{
                            macOS: {
                              modifiers: ["cmd", "opt"],
                              key: "arrowLeft",
                            },
                            Windows: {
                              modifiers: ["ctrl", "alt"],
                              key: "arrowLeft",
                            },
                          }}
                          onAction={() => handleMoveFolder(folder, "left")}
                        />
                        <Action
                          title={t.moveRight}
                          icon={Icon.ArrowRight}
                          shortcut={{
                            macOS: {
                              modifiers: ["cmd", "opt"],
                              key: "arrowRight",
                            },
                            Windows: {
                              modifiers: ["ctrl", "alt"],
                              key: "arrowRight",
                            },
                          }}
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
                          onAction={() => handleDeleteFolder(folder)}
                        />
                      </ActionPanel.Section>

                      <ActionPanel.Section title={t.backupSection}>
                        <Action.CopyToClipboard
                          title={t.exportBackup}
                          icon={Icon.Download}
                          content={JSON.stringify(visibleFolders, null, 2)}
                          onCopy={() => {
                            showToast({
                              style: Toast.Style.Success,
                              title: t.exportSuccessTitle,
                              message: t.exportSuccessMessage(
                                visibleFolders.length,
                              ),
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

                      <ActionPanel.Section>
                        <Action
                          title={
                            showShortcutHints
                              ? t.hideShortcutHintsAction
                              : t.showShortcutHintsAction
                          }
                          icon={showShortcutHints ? Icon.EyeDisabled : Icon.Eye}
                          shortcut={{
                            macOS: { modifiers: ["cmd", "shift"], key: "h" },
                            Windows: {
                              modifiers: ["ctrl", "shift"],
                              key: "h",
                            },
                          }}
                          onAction={handleToggleShortcutHints}
                        />
                      </ActionPanel.Section>
                    </ActionPanel>
                  }
                />
              );
            },
          )}
        </Grid.Section>
      )}
    </Grid>
  );
}
