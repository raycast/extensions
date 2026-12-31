import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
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
import { formatFolderTitle } from "./utils/storage";

export default function ManageFolders() {
  const { snapshot, folders, showShortcutHints, isLoading, error, revalidate } =
    useFoldersState({ prewarmIcons: true, warmRunningApps: true });

  const {
    handleDeleteFolder,
    handleMoveFolder,
    handleDuplicateFolder,
    handleResetFolders,
    handleCleanUpMissing,
  } = useFolderMutations(showShortcutHints, revalidate);

  const totalMissingCount = folders.reduce(
    (sum, f) => sum + countMissingItems(f),
    0,
  );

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
          actions={<FoldersEmptyActions onChanged={revalidate} />}
        />
      ) : (
        <List.Section title={`${t.allFoldersTitle} (${folders.length})`}>
          {folders.map((folder) => {
            const slotText = folder.slot ? t.slotN(folder.slot) : t.noSlot;
            const folderMissingCount = countMissingItems(folder);
            const hasAppItems = folder.apps.some(
              (a) => getItemType(a) === "app",
            );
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
                title={formatFolderTitle(folder)}
                subtitle={t.appsCount(folder.apps.length)}
                keywords={buildFolderSearchKeywords(folder)}
                icon={getFolderIconSource(folder)}
                accessories={accessories}
                actions={
                  <ActionPanel>
                    <FolderOpenSection
                      folder={folder}
                      hasAppItems={hasAppItems}
                      openTarget={
                        <AppGrid
                          folder={folder}
                          initialAllFolders={folders}
                          initialShowShortcutHints={showShortcutHints}
                          onUpdateFolder={revalidate}
                        />
                      }
                      onLaunched={revalidate}
                    />
                    <FolderManagementSection
                      folder={folder}
                      totalFolders={folders.length}
                      layout="list"
                      missingCount={totalMissingCount}
                      cleanUpAll={true}
                      onChanged={revalidate}
                      onDuplicate={() => handleDuplicateFolder(folder)}
                      onMove={(dir) => handleMoveFolder(folder, dir)}
                      onDelete={() => handleDeleteFolder(folder)}
                      onCleanUp={() => handleCleanUpMissing(totalMissingCount)}
                    />
                    <FolderBackupSection
                      folders={folders}
                      onImported={revalidate}
                      onReset={handleResetFolders}
                    />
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
