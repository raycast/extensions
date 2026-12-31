import {
  Action,
  ActionPanel,
  Color,
  Grid,
  Icon,
  LaunchProps,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useEffect, useMemo, useRef } from "react";
import { AppGrid } from "./components/AppGrid";
import {
  FolderBackupSection,
  FolderManagementSection,
  FolderOpenSection,
  FoldersEmptyActions,
  useFolderMutations,
} from "./components/FolderActions";
import { useFoldersState } from "./hooks/useFoldersState";
import { t } from "./utils/i18n";
import { getFolderIconSource } from "./utils/iconExtractor";
import {
  buildFolderSearchKeywords,
  countMissingItems,
  getItemType,
} from "./utils/itemHelpers";
import { quickNumberShortcut, SHORTCUTS } from "./utils/shortcuts";
import { formatFolderTitle, getGridColumns } from "./utils/storage";

export default function Command(
  props: LaunchProps<{ launchContext?: { folderId?: string } }>,
) {
  const { push } = useNavigation();
  const hasPushedContextRef = useRef(false);
  const {
    snapshot: dashboardData,
    folders: visibleFolders,
    showShortcutHints,
    isLoading,
    error,
    revalidate,
    renderVersion,
  } = useFoldersState({ prewarmIcons: true, warmRunningApps: true });

  const {
    handleDeleteFolder,
    handleMoveFolder,
    handleDuplicateFolder,
    handleResetFolders,
    handleCleanUpMissing,
    handleToggleShortcutHints,
  } = useFolderMutations(showShortcutHints, revalidate);

  const quickOpenFolders = useMemo(
    () => visibleFolders.slice(0, 9),
    [visibleFolders],
  );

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
        searchKeywords: buildFolderSearchKeywords(folder),
      })),
    [visibleFolders, showShortcutHints, renderVersion],
  );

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

  return (
    <Grid
      isLoading={!dashboardData && isLoading}
      columns={getGridColumns()}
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
          actions={<FoldersEmptyActions onChanged={revalidate} />}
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
              searchKeywords,
            }) => (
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
                    <FolderOpenSection
                      folder={folder}
                      hasAppItems={hasAppItems}
                      openTarget={
                        <AppGrid
                          folder={folder}
                          initialAllFolders={visibleFolders}
                          initialShowShortcutHints={showShortcutHints}
                          onUpdateFolder={revalidate}
                        />
                      }
                      onLaunched={revalidate}
                    />
                    <ActionPanel.Section title={t.quickOpenSection}>
                      {quickOpenFolders.map((targetFolder, idx) => (
                        <Action.Push
                          key={`quick_open_${targetFolder.id}`}
                          title={formatFolderTitle(targetFolder)}
                          icon={Icon.ArrowRight}
                          shortcut={quickNumberShortcut(idx + 1)}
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
                    <FolderManagementSection
                      folder={folder}
                      totalFolders={visibleFolders.length}
                      layout="grid"
                      missingCount={folderMissingCount}
                      onChanged={revalidate}
                      onDuplicate={() => handleDuplicateFolder(folder)}
                      onMove={(dir) => handleMoveFolder(folder, dir)}
                      onDelete={() => handleDeleteFolder(folder)}
                      onCleanUp={() =>
                        handleCleanUpMissing(folderMissingCount, folder.id)
                      }
                    />
                    <FolderBackupSection
                      folders={visibleFolders}
                      onImported={revalidate}
                      onReset={handleResetFolders}
                    />
                    <ActionPanel.Section>
                      <Action
                        title={
                          showShortcutHints
                            ? t.hideShortcutHintsAction
                            : t.showShortcutHintsAction
                        }
                        icon={showShortcutHints ? Icon.EyeDisabled : Icon.Eye}
                        shortcut={SHORTCUTS.toggleShortcutHints}
                        onAction={handleToggleShortcutHints}
                      />
                    </ActionPanel.Section>
                  </ActionPanel>
                }
              />
            ),
          )}
        </Grid.Section>
      )}
    </Grid>
  );
}
