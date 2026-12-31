import {
  Alert,
  Color,
  confirmAlert,
  Grid,
  Icon,
  Image,
  launchCommand,
  LaunchType,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import {
  createDeeplink,
  getFavicon,
  showFailureToast,
  usePromise,
} from "@raycast/utils";
import { useEffect, useMemo, useState } from "react";
import { useFoldersState } from "../hooks/useFoldersState";
import { AppItem, Folder, FolderSortOrder, FolderViewMode } from "../types";
import {
  formatDisplayAppName,
  formatShortParentPath,
} from "../utils/formHelpers";
import { t } from "../utils/i18n";
import {
  cacheFaviconAsync,
  getCachedFaviconSync,
  getFolderIconSource,
  getHighResAppIcon,
  getHighResAppIconSync,
  getLocalAppFallbackIcon,
  refreshStaleFolderIcon,
  resolveItemCustomIconSource,
} from "../utils/iconExtractor";
import {
  countMissingItems,
  getItemType,
  getSortedFolderItems,
  getSortOrderLabel,
  isItemMissing,
} from "../utils/itemHelpers";
import {
  getCachedLnkTargetSync,
  IS_WINDOWS,
  normalizePathKey,
  resolveWindowsLnkTargets,
} from "../utils/platform";
import {
  forceQuitAllAppsInFolder,
  forceQuitSingleApp,
  getCachedRunningAppPathsSync,
  getRunningAppPaths,
  isAppItemRunning,
  quitAllAppsInFolder,
  quitSingleApp,
} from "../utils/processControl";
import {
  formatFolderTitle,
  getFolders,
  getGridColumns,
  moveAppInFolder,
  removeAppFromFolder,
  removeMissingItemsFromFolder,
  setShowShortcutHints,
  updateFolder,
  updateItemInFolder,
} from "../utils/storage";
import { AppFolderEmptyActions, AppItemActionPanel } from "./AppItemActions";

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

  const {
    folders: allFolders,
    showShortcutHints,
    revalidate: revalidateContext,
  } = useFoldersState({
    initialFolders: initialAllFolders,
    initialShowShortcutHints,
  });

  useEffect(() => {
    setCurrentFolder(folder);
  }, [folder.id]);

  const activeFolder = useMemo(
    () => allFolders.find((f) => f.id === currentFolder.id) ?? currentFolder,
    [allFolders, currentFolder],
  );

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
    [activeFolder.apps],
  );

  useEffect(() => {
    let isMounted = true;
    async function loadFallbackIcons() {
      const missingApps = activeFolder.apps.filter((a) => {
        const type = getItemType(a);
        return (
          (type === "app" || type === "folder" || type === "file") &&
          !isItemMissing(a) &&
          !getHighResAppIconSync(a.path) &&
          !asyncFallbackIcons[a.path]
        );
      });
      const cachedFolders = activeFolder.apps.filter(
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

      if (!isMounted) return;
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
    const timer = setTimeout(() => {
      if (isMounted) void loadFallbackIcons();
    }, 50);
    return () => {
      isMounted = false;
      clearTimeout(timer);
    };
  }, [activeFolder.apps]);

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

  async function handleDataChanged() {
    try {
      const freshFolders = await getFolders();
      const refreshed = freshFolders.find((f) => f.id === activeFolder.id);
      if (refreshed) {
        setCurrentFolder(refreshed);
      } else if (!isRoot) {
        await revalidateContext();
        await onUpdateFolder?.();
        pop();
        return;
      }
      await revalidateContext();
      await onUpdateFolder?.();
    } catch (err) {
      await showFailureToast(err, { title: t.errorTitle });
    }
  }

  async function runQuitAndRefresh(fn: () => Promise<unknown>) {
    await fn();
    await new Promise((resolve) => setTimeout(resolve, 300));
    await revalidateRunning();
  }

  async function handleToggleShortcutHints() {
    try {
      const next = !showShortcutHints;
      await setShowShortcutHints(next);
      await revalidateContext();
      await onUpdateFolder?.();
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

  async function handleToggleExclude(app: AppItem) {
    try {
      const nextExcluded = !app.excludeFromLaunchAll;
      await updateItemInFolder(activeFolder.id, app.id, {
        excludeFromLaunchAll: nextExcluded,
      });
      await showToast({
        style: Toast.Style.Success,
        title: nextExcluded
          ? t.excludedFromLaunchAllToast(app.name)
          : t.includedInLaunchAllToast(app.name),
      });
      await handleDataChanged();
    } catch (err) {
      await showFailureToast(err, { title: t.errorTitle });
    }
  }

  async function handleRemoveApp(app: AppItem) {
    try {
      await removeAppFromFolder(activeFolder.id, app.path);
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
      await onUpdateFolder?.();
    } catch (err) {
      await showFailureToast(err, { title: t.errorTitle });
    }
  }

  async function handleMoveApp(app: AppItem, direction: "left" | "right") {
    try {
      const updated = await moveAppInFolder(
        activeFolder.id,
        app.path,
        direction,
      );
      if (updated) {
        setCurrentFolder(updated);
        await revalidateContext();
        await onUpdateFolder?.();
      }
    } catch (err) {
      await showFailureToast(err, { title: t.errorTitle });
    }
  }

  async function handleSortChange(sortBy: FolderSortOrder) {
    try {
      const updated = await updateFolder(activeFolder.id, { sortBy });
      if (updated) setCurrentFolder(updated);
      await showToast({
        style: Toast.Style.Success,
        title: t.sortUpdatedToast(getSortOrderLabel(sortBy)),
      });
      await revalidateContext();
      await onUpdateFolder?.();
    } catch (err) {
      await showFailureToast(err, { title: t.errorTitle });
    }
  }

  async function handleToggleViewMode() {
    try {
      const nextMode: FolderViewMode =
        (activeFolder.viewMode ?? "grid") === "list" ? "grid" : "list";
      const updated = await updateFolder(activeFolder.id, {
        viewMode: nextMode,
      });
      if (updated) setCurrentFolder(updated);
      await showToast({
        style: Toast.Style.Success,
        title:
          nextMode === "list" ? t.switchedToListToast : t.switchedToGridToast,
      });
      await revalidateContext();
      await onUpdateFolder?.();
    } catch (err) {
      await showFailureToast(err, { title: t.errorTitle });
    }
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
      const removed = await removeMissingItemsFromFolder(activeFolder.id);
      await showToast({
        style: Toast.Style.Success,
        title: t.cleanUpSuccessToast(removed),
      });
      await handleDataChanged();
    } catch (err) {
      await showFailureToast(err, { title: t.errorTitle });
    }
  }

  function resolveItemIcon(app: AppItem): Image.ImageLike {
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
        return { source: Icon.Globe, tintColor: Color.Blue };
      }
      return { source: Icon.Globe, tintColor: Color.Blue };
    }
    const resolvedIconPath =
      getHighResAppIconSync(app.path) || asyncFallbackIcons[app.path];
    if (resolvedIconPath) {
      return { source: resolvedIconPath };
    }
    return getLocalAppFallbackIcon(app.path);
  }

  function resolveItemAccessory(app: AppItem): Grid.Item.Props["accessory"] {
    const excludedSuffix = app.excludeFromLaunchAll
      ? ` · ${t.excludedFromLaunchAllTooltip}`
      : "";
    if (isItemMissing(app)) {
      return {
        icon: { source: Icon.ExclamationMark, tintColor: Color.Orange },
        tooltip: `${t.missingItemTooltip(app.path)}${excludedSuffix}`,
      };
    }
    const itemType = getItemType(app);
    if (itemType === "url") {
      return {
        icon: { source: Icon.Globe, tintColor: Color.SecondaryText },
        tooltip: `${app.path}${excludedSuffix}`,
      };
    }
    if (itemType === "folder") {
      return {
        icon: { source: Icon.Folder, tintColor: Color.SecondaryText },
        tooltip: `${app.path}${excludedSuffix}`,
      };
    }
    if (itemType === "file") {
      return {
        icon: { source: Icon.Document, tintColor: Color.SecondaryText },
        tooltip: `${app.path}${excludedSuffix}`,
      };
    }
    if (runningAppPaths.has(app.path)) {
      return {
        icon: { source: Icon.CircleFilled, tintColor: Color.Green },
        tooltip: `${t.runningBadgeTooltip}${excludedSuffix}`,
      };
    }
    if (app.excludeFromLaunchAll) {
      return {
        icon: { source: Icon.MinusCircle, tintColor: Color.SecondaryText },
        tooltip: t.excludedFromLaunchAllTooltip,
      };
    }
    return undefined;
  }

  function resolveListAccessories(
    app: AppItem,
    index: number,
  ): List.Item.Accessory[] {
    const accessories: List.Item.Accessory[] = [];
    if (isItemMissing(app)) {
      accessories.push({
        icon: { source: Icon.ExclamationMark, tintColor: Color.Orange },
        tooltip: t.missingItemTooltip(app.path),
      });
    } else if (runningAppPaths.has(app.path)) {
      accessories.push({
        icon: { source: Icon.CircleFilled, tintColor: Color.Green },
        tooltip: t.runningBadgeTooltip,
      });
    }
    if (getItemType(app) === "url" && app.openWithApp) {
      accessories.push({
        text: formatDisplayAppName(app.openWithApp),
        tooltip: t.openWithBrowserTitle,
      });
    }
    if (app.excludeFromLaunchAll) {
      accessories.push({
        icon: { source: Icon.MinusCircle, tintColor: Color.SecondaryText },
        tooltip: t.excludedFromLaunchAllTooltip,
      });
    }
    if (showShortcutHints && index < 9) {
      accessories.push({ text: t.quickSlotBadge(index + 1) });
    }
    return accessories;
  }

  const sectionTitle = formatFolderTitle(activeFolder);
  const navigationTitle = activeFolder.slot
    ? `App Folder ${activeFolder.slot}`
    : "App Folder";
  const sortedItems = useMemo(
    () => getSortedFolderItems(activeFolder),
    [activeFolder],
  );
  const quickLaunchItems = useMemo(
    () => sortedItems.slice(0, 9),
    [sortedItems],
  );
  const missingCount = useMemo(
    () => countMissingItems(activeFolder),
    [activeFolder],
  );
  const hasAppItems = useMemo(
    () => activeFolder.apps.some((a) => getItemType(a) === "app"),
    [activeFolder.apps],
  );
  const folderQuicklink = useMemo(
    () =>
      createDeeplink({
        command: "open-app-folder",
        context: { folderId: activeFolder.id },
      }),
    [activeFolder.id],
  );
  const viewMode: FolderViewMode = activeFolder.viewMode ?? "grid";
  const sectionSubtitle =
    missingCount > 0
      ? `${t.appsCount(activeFolder.apps.length)} · ${t.missingCountBadge(missingCount)}`
      : t.appsCount(activeFolder.apps.length);

  const renderActions = (app: AppItem) => (
    <AppItemActionPanel
      app={app}
      currentFolder={activeFolder}
      sortedItems={sortedItems}
      quickLaunchItems={quickLaunchItems}
      hasAppItems={hasAppItems}
      missingCount={missingCount}
      viewMode={viewMode}
      showShortcutHints={showShortcutHints}
      folderQuicklink={folderQuicklink}
      onDataChanged={handleDataChanged}
      onRevalidateRunning={revalidateRunning}
      onQuitSingleApp={(target) =>
        runQuitAndRefresh(() => quitSingleApp(target))
      }
      onForceQuitSingleApp={(target) =>
        runQuitAndRefresh(() => forceQuitSingleApp(target))
      }
      onQuitAllApps={() =>
        runQuitAndRefresh(() =>
          quitAllAppsInFolder(activeFolder.apps, activeFolder.name),
        )
      }
      onForceQuitAllApps={() =>
        runQuitAndRefresh(() =>
          forceQuitAllAppsInFolder(activeFolder.apps, activeFolder.name),
        )
      }
      onToggleExclude={handleToggleExclude}
      onSortChange={handleSortChange}
      onMoveApp={handleMoveApp}
      onCleanUpMissing={handleCleanUpMissing}
      onRemoveApp={handleRemoveApp}
      onToggleViewMode={handleToggleViewMode}
      onToggleShortcutHints={handleToggleShortcutHints}
      onBack={handleBack}
    />
  );

  const emptyActions = (
    <AppFolderEmptyActions
      currentFolder={activeFolder}
      folderQuicklink={folderQuicklink}
      viewMode={viewMode}
      onDataChanged={handleDataChanged}
      onToggleViewMode={handleToggleViewMode}
      onBack={handleBack}
    />
  );

  if (viewMode === "list") {
    return (
      <List
        navigationTitle={isRoot ? undefined : navigationTitle}
        searchBarPlaceholder={t.searchFolderAppsPlaceholder(activeFolder.name)}
      >
        {activeFolder.apps.length === 0 ? (
          <List.EmptyView
            icon={getFolderIconSource(activeFolder)}
            title={t.emptyFolderTitle(activeFolder.name)}
            description={t.emptyFolderDesc}
            actions={emptyActions}
          />
        ) : (
          <List.Section title={sectionTitle} subtitle={sectionSubtitle}>
            {sortedItems.map((app, index) => {
              const itemType = getItemType(app);
              const listSubtitle =
                itemType === "url"
                  ? app.path
                  : itemType === "file" || itemType === "folder"
                    ? formatShortParentPath(app.path)
                    : undefined;
              return (
                <List.Item
                  key={normalizePathKey(app.path)}
                  title={app.name}
                  subtitle={listSubtitle}
                  keywords={app.keywords}
                  icon={resolveItemIcon(app)}
                  accessories={resolveListAccessories(app, index)}
                  actions={renderActions(app)}
                />
              );
            })}
          </List.Section>
        )}
      </List>
    );
  }

  return (
    <Grid
      navigationTitle={isRoot ? undefined : navigationTitle}
      columns={getGridColumns()}
      aspectRatio="1"
      fit={Grid.Fit.Contain}
      inset={Grid.Inset.Small}
      searchBarPlaceholder={t.searchFolderAppsPlaceholder(activeFolder.name)}
    >
      {activeFolder.apps.length === 0 ? (
        <Grid.EmptyView
          icon={getFolderIconSource(activeFolder)}
          title={t.emptyFolderTitle(activeFolder.name)}
          description={t.emptyFolderDesc}
          actions={emptyActions}
        />
      ) : (
        <Grid.Section title={sectionTitle} subtitle={sectionSubtitle}>
          {sortedItems.map((app, index) => (
            <Grid.Item
              key={normalizePathKey(app.path)}
              title={app.name}
              subtitle={
                showShortcutHints && index < 9
                  ? t.quickSlotBadge(index + 1)
                  : undefined
              }
              keywords={app.keywords}
              content={resolveItemIcon(app)}
              accessory={resolveItemAccessory(app)}
              actions={renderActions(app)}
            />
          ))}
        </Grid.Section>
      )}
    </Grid>
  );
}
