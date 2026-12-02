import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Grid,
  Icon,
  Image,
  Keyboard,
  launchCommand,
  LaunchType,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import {
  createDeeplink,
  getFavicon,
  showFailureToast,
  useCachedPromise,
  usePromise,
} from "@raycast/utils";
import { useEffect, useMemo, useState } from "react";
import { AppItem, Folder, FolderSortOrder } from "../types";
import { launchAllApps, launchApp } from "../utils/apps";
import { t } from "../utils/i18n";
import {
  cacheFaviconAsync,
  getCachedFaviconSync,
  getFolderIconSource,
  getHighResAppIcon,
  getHighResAppIconSync,
  refreshStaleFolderIcon,
  resolveItemCustomIconSource,
} from "../utils/iconExtractor";
import {
  countMissingItems,
  getItemType,
  getSortedFolderItems,
  isItemMissing,
} from "../utils/itemHelpers";
import {
  getCachedLnkTargetSync,
  IS_WINDOWS,
  isLocalAbsolutePath,
  normalizePathKey,
  resolveWindowsLnkTargets,
} from "../utils/platform";
import {
  forceQuitAllAppsInFolder,
  forceQuitSingleApp,
  getCachedRunningAppPathsSync,
  getRunningAppPaths,
  isAppItemRunning,
  isProtectedApp,
  quitAllAppsInFolder,
  quitSingleApp,
} from "../utils/processControl";
import {
  formatFolderTitle,
  getFolders,
  getFoldersSync,
  getShowShortcutHintsSync,
  moveAppInFolder,
  moveAppToAnotherFolder,
  removeAppFromFolder,
  removeMissingItemsFromFolder,
  revalidateStorageSnapshot,
  setShowShortcutHints,
  updateFolder,
} from "../utils/storage";
import { AddAppView, AddCustomAppForm } from "./AddAppView";
import { AddUrlForm } from "./AddUrlForm";
import { CreateFolderForm } from "./CreateFolderForm";
import { EditFolderForm } from "./EditFolderForm";
import { EditItemForm } from "./EditItemForm";

// @raycast/eslint-plugin's prefer-common-shortcut misidentifies ⇧⌘S as Common.Duplicate (⌘D on macOS),
// so define the shortcut via a constant reference to preserve true ⇧⌘S / Ctrl+Shift+S at runtime.
const SORT_ITEMS_SHORTCUT: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd", "shift"], key: "s" },
  Windows: { modifiers: ["ctrl", "shift"], key: "s" },
};

function computeRunningInFolder(
  items: AppItem[],
  runningAll: Set<string>,
): Set<string> {
  const result = new Set<string>();
  for (const item of items) {
    if (isAppItemRunning(item, runningAll)) {
      result.add(item.path);
    }
  }
  return result;
}

interface AppGridProps {
  folder: Folder;
  initialAllFolders?: Folder[];
  initialShowShortcutHints?: boolean;
  onUpdateFolder?: () => unknown | Promise<unknown>;
  isRoot?: boolean;
  onBack?: () => void;
}

/**
 * Grid view displaying applications, URLs, and Finder folders inside an app folder.
 */
export function AppGrid({
  folder,
  initialAllFolders,
  initialShowShortcutHints,
  onUpdateFolder,
  isRoot = false,
  onBack,
}: AppGridProps) {
  const { pop } = useNavigation();
  const [currentFolder, setCurrentFolder] = useState<Folder>(folder);
  const [asyncFallbackIcons, setAsyncFallbackIcons] = useState<
    Record<string, string>
  >({});
  const [, setIconRefreshTick] = useState(0);
  const initialContext = useMemo(() => {
    const syncFolders = initialAllFolders ?? getFoldersSync();
    if (!syncFolders) return undefined;
    return {
      allFolders: syncFolders,
      showShortcutHints: initialShowShortcutHints ?? getShowShortcutHintsSync(),
    };
  }, []);

  const { data: gridContext, revalidate: revalidateContext } = useCachedPromise(
    async () => {
      const { folders: allFolders, showShortcutHints } =
        await revalidateStorageSnapshot();
      return { allFolders, showShortcutHints };
    },
    [],
    {
      initialData: initialContext,
      keepPreviousData: true,
    },
  );

  const allFolders = gridContext?.allFolders ?? [];
  const showShortcutHints = gridContext?.showShortcutHints ?? true;

  const initialRunningPaths = useMemo(() => {
    const syncRunning = getCachedRunningAppPathsSync();
    return syncRunning
      ? computeRunningInFolder(folder.apps, syncRunning)
      : new Set<string>();
  }, []);

  const {
    data: runningAppPaths = initialRunningPaths,
    revalidate: revalidateRunning,
  } = usePromise(
    async (items: AppItem[]) => {
      if (IS_WINDOWS) {
        const uncachedLnks = items
          .map((i) => i.path)
          .filter((p) => /\.lnk$/i.test(p) && !getCachedLnkTargetSync(p));
        if (uncachedLnks.length > 0) {
          await resolveWindowsLnkTargets(uncachedLnks);
        }
      }
      return computeRunningInFolder(items, await getRunningAppPaths());
    },
    [currentFolder.apps],
  );

  // Sync local state when parent folder prop updates
  useEffect(() => {
    setCurrentFolder((prev) =>
      JSON.stringify(prev) === JSON.stringify(folder) ? prev : folder,
    );
  }, [folder]);

  /**
   * Navigates back to the parent folder list, or opens All App Folders when launched directly as a root slot command.
   */
  async function handleBack() {
    if (onBack) {
      onBack();
      return;
    }
    if (!isRoot) {
      pop();
      return;
    }
    try {
      await launchCommand({
        name: "open-app-folder",
        type: LaunchType.UserInitiated,
      });
    } catch (err) {
      await showFailureToast(err, { title: t.errorTitle });
    }
  }

  async function handleToggleShortcutHints() {
    try {
      const next = !showShortcutHints;
      await setShowShortcutHints(next);
      await revalidateContext();
      if (onUpdateFolder) {
        await onUpdateFolder();
      }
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

  // Extract missing icons asynchronously in the background via bounded queue
  useEffect(() => {
    let isMounted = true;
    async function loadFallbackIcons() {
      const missingApps = currentFolder.apps.filter((a) => {
        const type = getItemType(a);
        return (
          (type === "app" || type === "folder" || type === "file") &&
          !isItemMissing(a) &&
          !getHighResAppIconSync(a.path) &&
          !asyncFallbackIcons[a.path]
        );
      });
      const cachedFolders = currentFolder.apps.filter(
        (a) =>
          getItemType(a) === "folder" &&
          !isItemMissing(a) &&
          Boolean(getHighResAppIconSync(a.path)),
      );
      if (missingApps.length === 0 && cachedFolders.length === 0) return;

      const [results, refreshedFolders] = await Promise.all([
        Promise.all(
          missingApps.map(async (app) => ({
            path: app.path,
            icon: await getHighResAppIcon(app.path),
          })),
        ),
        Promise.all(cachedFolders.map((f) => refreshStaleFolderIcon(f.path))),
      ]);

      if (isMounted) {
        if (results.length > 0) {
          setAsyncFallbackIcons((prev) => {
            let updated = false;
            const next = { ...prev };
            for (const item of results) {
              if (item.icon && next[item.path] !== item.icon) {
                next[item.path] = item.icon;
                updated = true;
              }
            }
            return updated ? next : prev;
          });
        }
        if (refreshedFolders.some(Boolean)) {
          setIconRefreshTick((v) => v + 1);
        }
      }
    }
    const timer = setTimeout(() => {
      if (isMounted) {
        void loadFallbackIcons();
      }
    }, 50);
    return () => {
      isMounted = false;
      clearTimeout(timer);
    };
  }, [currentFolder.apps]);

  /**
   * Refreshes folder state from LocalStorage when children views update data.
   */
  async function handleDataChanged() {
    try {
      const freshFolders = await getFolders();
      const refreshed = freshFolders.find((f) => f.id === currentFolder.id);
      if (refreshed) {
        setCurrentFolder(refreshed);
      }
      await revalidateContext();
      if (onUpdateFolder) {
        await onUpdateFolder();
      }
    } catch (err) {
      await showFailureToast(err, { title: t.errorTitle });
    }
  }

  async function handleMoveAppToFolder(
    app: AppItem,
    targetFolderId: string,
    targetFolderName: string,
  ) {
    try {
      const result = await moveAppToAnotherFolder(
        currentFolder.id,
        targetFolderId,
        app.path,
      );
      if (result.success) {
        await showToast({
          style: Toast.Style.Success,
          title: t.appMovedTitle,
          message: t.appMovedMessage(app.name, targetFolderName),
        });
        await handleDataChanged();
      }
    } catch (err) {
      await showFailureToast(err, { title: t.errorTitle });
    }
  }

  async function handleRemoveApp(app: AppItem) {
    try {
      await removeAppFromFolder(currentFolder.id, app.path);
      const targetKey = normalizePathKey(app.path);
      setCurrentFolder((prev) => ({
        ...prev,
        apps: prev.apps.filter((a) => normalizePathKey(a.path) !== targetKey),
      }));
      await showToast({
        style: Toast.Style.Success,
        title: t.appRemovedTitle,
        message: t.appRemovedMessage(app.name),
      });
      await revalidateContext();
      if (onUpdateFolder) {
        await onUpdateFolder();
      }
    } catch (err) {
      await showFailureToast(err, { title: t.errorTitle });
    }
  }

  async function handleMoveApp(app: AppItem, direction: "left" | "right") {
    try {
      const updated = await moveAppInFolder(
        currentFolder.id,
        app.path,
        direction,
      );
      if (updated) {
        setCurrentFolder(updated);
        await revalidateContext();
        if (onUpdateFolder) {
          await onUpdateFolder();
        }
      }
    } catch (err) {
      await showFailureToast(err, { title: t.errorTitle });
    }
  }

  const sectionTitle = formatFolderTitle(currentFolder);
  const navigationTitle = currentFolder.slot
    ? `App Folder ${currentFolder.slot}`
    : "App Folder";
  const sortedItems = useMemo(
    () => getSortedFolderItems(currentFolder),
    [currentFolder],
  );
  const quickLaunchItems = useMemo(
    () => sortedItems.slice(0, 9),
    [sortedItems],
  );
  const missingCount = useMemo(
    () => countMissingItems(currentFolder),
    [currentFolder],
  );
  const hasAppItems = useMemo(
    () => currentFolder.apps.some((a) => getItemType(a) === "app"),
    [currentFolder.apps],
  );
  const moveTargetFolders = useMemo(
    () =>
      allFolders
        .filter((f) => f.id !== currentFolder.id)
        .map((target) => ({
          id: target.id,
          name: target.name,
          title: formatFolderTitle(target),
          icon: Icon.Folder,
        })),
    [allFolders, currentFolder.id],
  );
  const folderQuicklink = useMemo(
    () =>
      createDeeplink({
        command: "open-app-folder",
        context: { folderId: currentFolder.id },
      }),
    [currentFolder.id],
  );

  async function handleSortChange(sortBy: FolderSortOrder) {
    try {
      const updated = await updateFolder(currentFolder.id, { sortBy });
      if (updated) {
        setCurrentFolder(updated);
      }
      const labels: Record<FolderSortOrder, string> = {
        manual: t.sortManual,
        mostUsed: t.sortMostUsed,
        recent: t.sortRecent,
        alphabetical: t.sortAlphabetical,
      };
      await showToast({
        style: Toast.Style.Success,
        title: t.sortUpdatedToast(labels[sortBy]),
      });
      await handleDataChanged();
    } catch (err) {
      await showFailureToast(err, { title: t.errorTitle });
    }
  }

  async function handleQuitAllApps() {
    await quitAllAppsInFolder(currentFolder.apps, currentFolder.name);
    await new Promise((resolve) => setTimeout(resolve, 300));
    await revalidateRunning();
  }

  async function handleQuitSingleApp(app: AppItem) {
    await quitSingleApp(app);
    await new Promise((resolve) => setTimeout(resolve, 300));
    await revalidateRunning();
  }

  async function handleForceQuitAllApps() {
    await forceQuitAllAppsInFolder(currentFolder.apps, currentFolder.name);
    await new Promise((resolve) => setTimeout(resolve, 300));
    await revalidateRunning();
  }

  async function handleForceQuitSingleApp(app: AppItem) {
    await forceQuitSingleApp(app);
    await new Promise((resolve) => setTimeout(resolve, 300));
    await revalidateRunning();
  }

  async function handleCleanUpMissing() {
    const confirmed = await confirmAlert({
      title: t.cleanUpConfirmTitle,
      message: t.cleanUpConfirmMessage(missingCount),
      primaryAction: {
        title: t.cleanUpMissingFolder(missingCount),
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;

    try {
      const removed = await removeMissingItemsFromFolder(currentFolder.id);
      await showToast({
        style: Toast.Style.Success,
        title: t.cleanUpSuccessToast(removed),
      });
      await handleDataChanged();
    } catch (err) {
      await showFailureToast(err, { title: t.errorTitle });
    }
  }

  function resolveItemGridContent(app: AppItem): Grid.Item.Props["content"] {
    if (isItemMissing(app)) {
      return { source: Icon.Warning, tintColor: Color.Orange };
    }
    const customIconSrc = resolveItemCustomIconSource(app.customIcon);
    if (customIconSrc) {
      return { source: customIconSrc };
    }
    const itemType = getItemType(app);
    if (itemType === "url") {
      try {
        if (/^https?:\/\//i.test(app.path)) {
          const cachedFavicon = getCachedFaviconSync(app.path);
          if (cachedFavicon) {
            return {
              source: cachedFavicon,
              mask: Image.Mask.RoundedRectangle,
            };
          }
          void cacheFaviconAsync(app.path);
          return getFavicon(app.path, {
            size: 64,
            fallback: Icon.Globe,
            mask: Image.Mask.RoundedRectangle,
          });
        }
      } catch {
        // Fallback to globe icon
      }
      return { source: Icon.Globe, tintColor: Color.Blue };
    }
    if (itemType === "folder" || itemType === "file") {
      const resolvedFolderIcon =
        getHighResAppIconSync(app.path) || asyncFallbackIcons[app.path];
      return resolvedFolderIcon
        ? { source: resolvedFolderIcon }
        : { fileIcon: app.path };
    }
    const resolvedIconPath =
      getHighResAppIconSync(app.path) || asyncFallbackIcons[app.path];
    if (resolvedIconPath) {
      return { source: resolvedIconPath };
    }
    return isLocalAbsolutePath(app.path)
      ? { fileIcon: app.path }
      : { source: Icon.AppWindow };
  }

  function resolveItemAccessory(app: AppItem): Grid.Item.Props["accessory"] {
    if (isItemMissing(app)) {
      return {
        icon: { source: Icon.ExclamationMark, tintColor: Color.Orange },
        tooltip: t.missingItemTooltip(app.path),
      };
    }
    const itemType = getItemType(app);
    if (itemType === "url") {
      return {
        icon: { source: Icon.Globe, tintColor: Color.SecondaryText },
        tooltip: app.path,
      };
    }
    if (itemType === "folder") {
      return {
        icon: { source: Icon.Folder, tintColor: Color.SecondaryText },
        tooltip: app.path,
      };
    }
    if (itemType === "file") {
      return {
        icon: { source: Icon.Document, tintColor: Color.SecondaryText },
        tooltip: app.path,
      };
    }
    if (runningAppPaths.has(app.path)) {
      return {
        icon: { source: Icon.CircleFilled, tintColor: Color.Green },
        tooltip: t.runningBadgeTooltip,
      };
    }
    return undefined;
  }

  return (
    <Grid
      navigationTitle={isRoot ? undefined : navigationTitle}
      columns={6}
      aspectRatio="1"
      fit={Grid.Fit.Contain}
      inset={Grid.Inset.Small}
      searchBarPlaceholder={t.searchFolderAppsPlaceholder(currentFolder.name)}
    >
      {currentFolder.apps.length === 0 ? (
        <Grid.EmptyView
          icon={getFolderIconSource(currentFolder)}
          title={t.emptyFolderTitle(currentFolder.name)}
          description={t.emptyFolderDesc}
          actions={
            <ActionPanel>
              <Action.Push
                title={t.addApp}
                icon={Icon.Plus}
                shortcut={Keyboard.Shortcut.Common.New}
                target={
                  <AddAppView
                    folder={currentFolder}
                    onAppAdded={handleDataChanged}
                  />
                }
              />
              <Action.Push
                title={t.addCustomAppAction}
                icon={IS_WINDOWS ? Icon.Folder : Icon.Finder}
                shortcut={Keyboard.Shortcut.Common.Open}
                target={
                  <AddCustomAppForm
                    folder={currentFolder}
                    onAppsAdded={handleDataChanged}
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
                    folder={currentFolder}
                    onItemAdded={handleDataChanged}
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
                  name: currentFolder.name,
                  link: folderQuicklink,
                }}
              />
              <Action.Push
                title={t.folderSettings}
                icon={Icon.Pencil}
                shortcut={Keyboard.Shortcut.Common.Edit}
                target={
                  <EditFolderForm
                    folder={currentFolder}
                    onUpdated={handleDataChanged}
                  />
                }
              />
              <Action.Push
                title={t.createFolder}
                icon={Icon.Folder}
                shortcut={{
                  macOS: { modifiers: ["cmd", "shift"], key: "n" },
                  Windows: { modifiers: ["ctrl", "shift"], key: "n" },
                }}
                target={
                  <CreateFolderForm onFolderCreated={handleDataChanged} />
                }
              />
              <Action
                title={t.back}
                icon={Icon.ArrowLeft}
                onAction={handleBack}
              />
            </ActionPanel>
          }
        />
      ) : (
        <Grid.Section
          title={sectionTitle}
          subtitle={
            missingCount > 0
              ? `${t.appsCount(currentFolder.apps.length)} · ${t.missingCountBadge(missingCount)}`
              : t.appsCount(currentFolder.apps.length)
          }
        >
          {sortedItems.map((app, index) => {
            const itemType = getItemType(app);
            const missing = isItemMissing(app);
            const protectedApp = isProtectedApp(app.path);
            const activeSort = currentFolder.sortBy ?? "manual";

            return (
              <Grid.Item
                key={app.id}
                title={app.name}
                subtitle={
                  showShortcutHints && index < 9
                    ? t.quickSlotBadge(index + 1)
                    : undefined
                }
                keywords={app.keywords}
                content={resolveItemGridContent(app)}
                accessory={resolveItemAccessory(app)}
                actions={
                  <ActionPanel>
                    <ActionPanel.Section title={t.launchSection}>
                      <Action
                        title={t.launchApp(app.name)}
                        icon={itemType === "url" ? Icon.Globe : Icon.Play}
                        onAction={async () => {
                          await launchApp(app, currentFolder.id);
                          await handleDataChanged();
                        }}
                      />
                      {itemType === "url" ? (
                        <Action.CopyToClipboard
                          title={t.copyUrl}
                          content={app.path}
                        />
                      ) : (
                        !missing &&
                        isLocalAbsolutePath(app.path) && (
                          <Action.ShowInFinder path={app.path} />
                        )
                      )}
                      {currentFolder.apps.length > 1 && (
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
                              sortedItems,
                              currentFolder.name,
                              currentFolder.id,
                            );
                            await handleDataChanged();
                          }}
                        />
                      )}
                      {itemType === "app" && !missing && !protectedApp && (
                        <>
                          <Action
                            title={t.quitApp(app.name)}
                            icon={Icon.XMarkCircle}
                            style={Action.Style.Destructive}
                            shortcut={{
                              macOS: { modifiers: ["opt"], key: "q" },
                              Windows: { modifiers: ["alt"], key: "q" },
                            }}
                            onAction={() => handleQuitSingleApp(app)}
                          />
                          <Action
                            title={t.forceQuitApp(app.name)}
                            icon={Icon.ExclamationMark}
                            style={Action.Style.Destructive}
                            onAction={() => handleForceQuitSingleApp(app)}
                          />
                        </>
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
                            onAction={handleQuitAllApps}
                          />
                          <Action
                            title={t.forceQuitAllApps}
                            icon={Icon.ExclamationMark}
                            style={Action.Style.Destructive}
                            onAction={handleForceQuitAllApps}
                          />
                        </>
                      )}
                    </ActionPanel.Section>

                    <ActionPanel.Section title={t.quickLaunchSection}>
                      {quickLaunchItems.map((targetApp, idx) => (
                        <Action
                          key={`quick_launch_${targetApp.id}`}
                          title={t.launchApp(targetApp.name)}
                          icon={Icon.Play}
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
                          onAction={async () => {
                            await launchApp(targetApp, currentFolder.id);
                            await handleDataChanged();
                          }}
                        />
                      ))}
                    </ActionPanel.Section>

                    <ActionPanel.Section title={t.appManagementSection}>
                      <Action.Push
                        title={t.addApp}
                        icon={Icon.Plus}
                        shortcut={Keyboard.Shortcut.Common.New}
                        target={
                          <AddAppView
                            folder={currentFolder}
                            onAppAdded={handleDataChanged}
                          />
                        }
                      />
                      <Action.Push
                        title={t.addCustomAppAction}
                        icon={IS_WINDOWS ? Icon.Folder : Icon.Finder}
                        shortcut={Keyboard.Shortcut.Common.Open}
                        target={
                          <AddCustomAppForm
                            folder={currentFolder}
                            onAppsAdded={handleDataChanged}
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
                            folder={currentFolder}
                            onItemAdded={handleDataChanged}
                          />
                        }
                      />
                      <Action.Push
                        title={t.editItemAction}
                        icon={Icon.Pencil}
                        shortcut={{
                          macOS: { modifiers: ["cmd", "shift"], key: "e" },
                          Windows: { modifiers: ["ctrl", "shift"], key: "e" },
                        }}
                        target={
                          <EditItemForm
                            folder={currentFolder}
                            item={app}
                            onUpdated={handleDataChanged}
                          />
                        }
                      />
                      {moveTargetFolders.length > 0 && (
                        <ActionPanel.Submenu
                          title={t.moveToFolder}
                          icon={Icon.Folder}
                          shortcut={{
                            macOS: { modifiers: ["cmd", "shift"], key: "m" },
                            Windows: {
                              modifiers: ["ctrl", "shift"],
                              key: "m",
                            },
                          }}
                        >
                          {moveTargetFolders.map((target) => (
                            <Action
                              key={`move_to_${target.id}`}
                              title={target.title}
                              icon={target.icon}
                              onAction={() =>
                                handleMoveAppToFolder(
                                  app,
                                  target.id,
                                  target.name,
                                )
                              }
                            />
                          ))}
                        </ActionPanel.Submenu>
                      )}
                      <ActionPanel.Submenu
                        title={t.sortItemsBy}
                        icon={Icon.List}
                        shortcut={SORT_ITEMS_SHORTCUT}
                      >
                        <Action
                          title={t.sortManual}
                          icon={
                            activeSort === "manual"
                              ? Icon.CheckCircle
                              : Icon.List
                          }
                          onAction={() => handleSortChange("manual")}
                        />
                        <Action
                          title={t.sortMostUsed}
                          icon={
                            activeSort === "mostUsed"
                              ? Icon.CheckCircle
                              : Icon.Star
                          }
                          onAction={() => handleSortChange("mostUsed")}
                        />
                        <Action
                          title={t.sortRecent}
                          icon={
                            activeSort === "recent"
                              ? Icon.CheckCircle
                              : Icon.Clock
                          }
                          onAction={() => handleSortChange("recent")}
                        />
                        <Action
                          title={t.sortAlphabetical}
                          icon={
                            activeSort === "alphabetical"
                              ? Icon.CheckCircle
                              : Icon.Text
                          }
                          onAction={() => handleSortChange("alphabetical")}
                        />
                      </ActionPanel.Submenu>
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
                        onAction={() => handleMoveApp(app, "left")}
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
                        onAction={() => handleMoveApp(app, "right")}
                      />
                      {missingCount > 0 && (
                        <Action
                          title={t.cleanUpMissingFolder(missingCount)}
                          icon={Icon.Trash}
                          style={Action.Style.Destructive}
                          onAction={handleCleanUpMissing}
                        />
                      )}
                      <Action
                        title={t.removeApp}
                        icon={Icon.Trash}
                        style={Action.Style.Destructive}
                        shortcut={Keyboard.Shortcut.Common.Remove}
                        onAction={() => handleRemoveApp(app)}
                      />
                    </ActionPanel.Section>

                    <ActionPanel.Section title={t.folderManagementSection}>
                      <Action.CreateQuicklink
                        title={t.createFolderQuicklink}
                        icon={Icon.Link}
                        shortcut={{
                          macOS: { modifiers: ["cmd", "shift"], key: "l" },
                          Windows: { modifiers: ["ctrl", "shift"], key: "l" },
                        }}
                        quicklink={{
                          name: currentFolder.name,
                          link: folderQuicklink,
                        }}
                      />
                      <Action.Push
                        title={t.createFolder}
                        icon={Icon.Folder}
                        shortcut={{
                          macOS: { modifiers: ["cmd", "shift"], key: "n" },
                          Windows: { modifiers: ["ctrl", "shift"], key: "n" },
                        }}
                        target={
                          <CreateFolderForm
                            onFolderCreated={handleDataChanged}
                          />
                        }
                      />
                      <Action.Push
                        title={t.folderSettings}
                        icon={Icon.Pencil}
                        shortcut={Keyboard.Shortcut.Common.Edit}
                        target={
                          <EditFolderForm
                            folder={currentFolder}
                            onUpdated={handleDataChanged}
                          />
                        }
                      />
                      <Action
                        title={t.back}
                        icon={Icon.ArrowLeft}
                        onAction={handleBack}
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
                          Windows: { modifiers: ["ctrl", "shift"], key: "h" },
                        }}
                        onAction={handleToggleShortcutHints}
                      />
                    </ActionPanel.Section>
                  </ActionPanel>
                }
              />
            );
          })}
        </Grid.Section>
      )}
    </Grid>
  );
}
