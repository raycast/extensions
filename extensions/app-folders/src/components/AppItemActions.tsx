import { Action, ActionPanel, Icon, Keyboard } from "@raycast/api";
import { AppItem, Folder, FolderSortOrder, FolderViewMode } from "../types";
import { launchAllApps, launchApp } from "../utils/apps";
import { t } from "../utils/i18n";
import {
  getItemType,
  isItemMissing,
  SORT_ORDER_OPTIONS,
} from "../utils/itemHelpers";
import {
  IS_WINDOWS,
  isLocalAbsolutePath,
  normalizePathKey,
} from "../utils/platform";
import { isProtectedApp } from "../utils/processControl";
import { quickNumberShortcut, SHORTCUTS } from "../utils/shortcuts";
import { AddAppView, AddCustomAppForm } from "./AddAppView";
import { AddUrlForm } from "./AddUrlForm";
import { EditItemForm } from "./EditItemForm";
import { ReorderActions } from "./FolderActions";
import { FolderForm } from "./FolderForm";

interface AppFolderEmptyActionsProps {
  currentFolder: Folder;
  folderQuicklink: string;
  viewMode: FolderViewMode;
  onDataChanged: () => unknown | Promise<unknown>;
  onToggleViewMode: () => unknown | Promise<unknown>;
  onBack: () => unknown | Promise<unknown>;
}

export function AppFolderEmptyActions({
  currentFolder,
  folderQuicklink,
  viewMode,
  onDataChanged,
  onToggleViewMode,
  onBack,
}: AppFolderEmptyActionsProps) {
  return (
    <ActionPanel>
      <Action.Push
        title={t.addApp}
        icon={Icon.Plus}
        shortcut={Keyboard.Shortcut.Common.New}
        target={
          <AddAppView folder={currentFolder} onAppAdded={onDataChanged} />
        }
      />
      <Action.Push
        title={t.addCustomAppAction}
        icon={IS_WINDOWS ? Icon.Folder : Icon.Finder}
        shortcut={Keyboard.Shortcut.Common.Open}
        target={
          <AddCustomAppForm
            folder={currentFolder}
            onAppsAdded={onDataChanged}
          />
        }
      />
      <Action.Push
        title={t.addUrlAction}
        icon={Icon.Globe}
        shortcut={SHORTCUTS.addUrl}
        target={
          <AddUrlForm folder={currentFolder} onItemAdded={onDataChanged} />
        }
      />
      <Action.CreateQuicklink
        title={t.createFolderQuicklink}
        icon={Icon.Link}
        shortcut={SHORTCUTS.createQuicklink}
        quicklink={{ name: currentFolder.name, link: folderQuicklink }}
      />
      <Action.Push
        title={t.folderSettings}
        icon={Icon.Pencil}
        shortcut={Keyboard.Shortcut.Common.Edit}
        target={<FolderForm folder={currentFolder} onSaved={onDataChanged} />}
      />
      <Action
        title={viewMode === "list" ? t.switchToGridView : t.switchToListView}
        icon={viewMode === "list" ? Icon.AppWindowGrid3x3 : Icon.List}
        shortcut={SHORTCUTS.toggleViewMode}
        onAction={onToggleViewMode}
      />
      <Action title={t.back} icon={Icon.ArrowLeft} onAction={onBack} />
    </ActionPanel>
  );
}

interface AppItemActionPanelProps {
  app: AppItem;
  currentFolder: Folder;
  sortedItems: AppItem[];
  quickLaunchItems: AppItem[];
  hasAppItems: boolean;
  missingCount: number;
  viewMode: FolderViewMode;
  showShortcutHints: boolean;
  folderQuicklink: string;
  onDataChanged: () => unknown | Promise<unknown>;
  onRevalidateRunning: () => unknown | Promise<unknown>;
  onQuitSingleApp: (app: AppItem) => unknown | Promise<unknown>;
  onForceQuitSingleApp: (app: AppItem) => unknown | Promise<unknown>;
  onQuitAllApps: () => unknown | Promise<unknown>;
  onForceQuitAllApps: () => unknown | Promise<unknown>;
  onToggleExclude: (app: AppItem) => unknown | Promise<unknown>;
  onSortChange: (sortBy: FolderSortOrder) => unknown | Promise<unknown>;
  onMoveApp: (app: AppItem, direction: "left" | "right") => unknown;
  onCleanUpMissing: () => unknown | Promise<unknown>;
  onRemoveApp: (app: AppItem) => unknown | Promise<unknown>;
  onToggleViewMode: () => unknown | Promise<unknown>;
  onToggleShortcutHints: () => unknown | Promise<unknown>;
  onBack: () => unknown | Promise<unknown>;
}

export function AppItemActionPanel({
  app,
  currentFolder,
  sortedItems,
  quickLaunchItems,
  hasAppItems,
  missingCount,
  viewMode,
  showShortcutHints,
  folderQuicklink,
  onDataChanged,
  onRevalidateRunning,
  onQuitSingleApp,
  onForceQuitSingleApp,
  onQuitAllApps,
  onForceQuitAllApps,
  onToggleExclude,
  onSortChange,
  onMoveApp,
  onCleanUpMissing,
  onRemoveApp,
  onToggleViewMode,
  onToggleShortcutHints,
  onBack,
}: AppItemActionPanelProps) {
  const itemType = getItemType(app);
  const missing = isItemMissing(app);
  const protectedApp = isProtectedApp(app.path);
  const activeSort = currentFolder.sortBy ?? "manual";

  return (
    <ActionPanel>
      <ActionPanel.Section title={t.launchSection}>
        <Action
          title={t.launchApp(app.name)}
          icon={itemType === "url" ? Icon.Globe : Icon.Play}
          onAction={async () => {
            await launchApp(app, currentFolder.id);
            await onRevalidateRunning();
            await onDataChanged();
          }}
        />
        {itemType === "url" ? (
          <Action.CopyToClipboard title={t.copyUrl} content={app.path} />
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
            shortcut={SHORTCUTS.openAll}
            onAction={async () => {
              await launchAllApps(
                sortedItems,
                currentFolder.name,
                currentFolder.id,
              );
              await onRevalidateRunning();
              await onDataChanged();
            }}
          />
        )}
        {itemType === "app" && !missing && !protectedApp && (
          <>
            <Action
              title={t.quitApp(app.name)}
              icon={Icon.XMarkCircle}
              style={Action.Style.Destructive}
              shortcut={SHORTCUTS.quitApp}
              onAction={() => onQuitSingleApp(app)}
            />
            <Action
              title={t.forceQuitApp(app.name)}
              icon={Icon.ExclamationMark}
              style={Action.Style.Destructive}
              onAction={() => onForceQuitSingleApp(app)}
            />
          </>
        )}
        {hasAppItems && (
          <>
            <Action
              title={t.quitAllApps}
              icon={Icon.XMarkCircleFilled}
              style={Action.Style.Destructive}
              shortcut={SHORTCUTS.quitAll}
              onAction={onQuitAllApps}
            />
            <Action
              title={t.forceQuitAllApps}
              icon={Icon.ExclamationMark}
              style={Action.Style.Destructive}
              onAction={onForceQuitAllApps}
            />
          </>
        )}
      </ActionPanel.Section>

      <ActionPanel.Section title={t.quickLaunchSection}>
        {quickLaunchItems.map((targetApp, idx) => (
          <Action
            key={`quick_launch_${idx}_${normalizePathKey(targetApp.path)}`}
            title={t.launchApp(targetApp.name)}
            icon={Icon.Play}
            shortcut={quickNumberShortcut(idx + 1)}
            onAction={async () => {
              await launchApp(targetApp, currentFolder.id);
              await onRevalidateRunning();
              await onDataChanged();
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
            <AddAppView folder={currentFolder} onAppAdded={onDataChanged} />
          }
        />
        <Action.Push
          title={t.addCustomAppAction}
          icon={IS_WINDOWS ? Icon.Folder : Icon.Finder}
          shortcut={Keyboard.Shortcut.Common.Open}
          target={
            <AddCustomAppForm
              folder={currentFolder}
              onAppsAdded={onDataChanged}
            />
          }
        />
        <Action.Push
          title={t.addUrlAction}
          icon={Icon.Globe}
          shortcut={SHORTCUTS.addUrl}
          target={
            <AddUrlForm folder={currentFolder} onItemAdded={onDataChanged} />
          }
        />
        <Action.Push
          title={t.editItemAction}
          icon={Icon.Pencil}
          shortcut={SHORTCUTS.editItem}
          target={
            <EditItemForm
              folder={currentFolder}
              item={app}
              onUpdated={onDataChanged}
            />
          }
        />
        <Action
          title={
            app.excludeFromLaunchAll
              ? t.includeInLaunchAllAction
              : t.excludeFromLaunchAllAction
          }
          icon={app.excludeFromLaunchAll ? Icon.CheckCircle : Icon.MinusCircle}
          onAction={() => onToggleExclude(app)}
        />
        <ActionPanel.Submenu
          title={t.sortItemsBy}
          icon={Icon.List}
          shortcut={SHORTCUTS.sortItems}
        >
          {SORT_ORDER_OPTIONS.map((opt) => (
            <Action
              key={opt.value}
              title={opt.title}
              icon={activeSort === opt.value ? Icon.CheckCircle : opt.icon}
              onAction={() => onSortChange(opt.value)}
            />
          ))}
        </ActionPanel.Submenu>
        {sortedItems.length > 1 && (
          <ReorderActions
            layout={viewMode}
            onMove={(dir) => onMoveApp(app, dir)}
          />
        )}
        {missingCount > 0 && (
          <Action
            title={t.cleanUpMissingFolder(missingCount)}
            icon={Icon.Trash}
            style={Action.Style.Destructive}
            onAction={onCleanUpMissing}
          />
        )}
        <Action
          title={t.removeApp}
          icon={Icon.Trash}
          style={Action.Style.Destructive}
          shortcut={Keyboard.Shortcut.Common.Remove}
          onAction={() => onRemoveApp(app)}
        />
      </ActionPanel.Section>

      <ActionPanel.Section title={t.folderManagementSection}>
        <Action.CreateQuicklink
          title={t.createFolderQuicklink}
          icon={Icon.Link}
          shortcut={SHORTCUTS.createQuicklink}
          quicklink={{ name: currentFolder.name, link: folderQuicklink }}
        />
        <Action.Push
          title={t.folderSettings}
          icon={Icon.Pencil}
          shortcut={Keyboard.Shortcut.Common.Edit}
          target={<FolderForm folder={currentFolder} onSaved={onDataChanged} />}
        />
        <Action title={t.back} icon={Icon.ArrowLeft} onAction={onBack} />
      </ActionPanel.Section>

      <ActionPanel.Section>
        <Action
          title={viewMode === "list" ? t.switchToGridView : t.switchToListView}
          icon={viewMode === "list" ? Icon.AppWindowGrid3x3 : Icon.List}
          shortcut={SHORTCUTS.toggleViewMode}
          onAction={onToggleViewMode}
        />
        <Action
          title={
            showShortcutHints
              ? t.hideShortcutHintsAction
              : t.showShortcutHintsAction
          }
          icon={showShortcutHints ? Icon.EyeDisabled : Icon.Eye}
          shortcut={SHORTCUTS.toggleShortcutHints}
          onAction={onToggleShortcutHints}
        />
      </ActionPanel.Section>
    </ActionPanel>
  );
}
