import { Action, ActionPanel, Color, confirmAlert, Icon, LaunchProps, List, showToast, Toast } from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { SyncFoldersForm } from "./components/SyncFoldersForm";
import { DryRunView } from "./dry-run";
import { useSyncFolders } from "./hooks";
import { MySyncFoldersContext, SyncFolders } from "./types";
import { lastSyncDate } from "./utils";
import { checkSyncRequest } from "./utils/presets";
import { takeSyncRequest } from "./utils/sync-folders-storage";

type SyncFoldersType = { id: string; name: string };

const FILTER_TYPES: SyncFoldersType[] = [
  { id: "all", name: "All" },
  { id: "never_sync", name: "Never Synchronize" },
  { id: "only_sync", name: "Only Synchronize" },
];

/**
 * The filter for the list: All, "Never Synchronize" or "Only Synchronize". Defined outside
 * `Command`, so a rerender does not remount it: a remount would put a launch-only default back.
 *
 * Opened on a preset (from the widget) it starts on All, so a saved filter cannot hide that preset,
 * and leaves the saved choice alone.
 */
function SyncFoldersDropdown({ startOnAll, onChange }: { startOnAll: boolean; onChange: (value: string) => void }) {
  return (
    <List.Dropdown
      tooltip="Filter Sync Folders"
      storeValue={!startOnAll}
      defaultValue={startOnAll ? "all" : undefined}
      onChange={onChange}
    >
      {FILTER_TYPES.map((filterType) => (
        <List.Dropdown.Item key={filterType.id} title={filterType.name} value={filterType.id} />
      ))}
    </List.Dropdown>
  );
}

export default function Command(props: LaunchProps<{ launchContext: MySyncFoldersContext }>) {
  const { syncFolders, deleteSyncFolders: deleteSyncFolder, runSyncFolders, isLoading, mutate } = useSyncFolders();

  const [dropDownFilter, setDropDownFilter] = useState<string>();

  const { select, sync } = props.launchContext ?? {};
  const syncStarted = useRef(false);

  // the Sync Presets widget asked for this sync: run it once the presets are loaded, if the user
  // confirmed it there and the preset is still what they confirmed
  useEffect(() => {
    if (!sync || !select || isLoading || syncStarted.current) return;
    syncStarted.current = true;
    const preset = syncFolders?.find(({ id }) => id === select);
    takeSyncRequest().then((request) => {
      const check = checkSyncRequest(request, select, preset, Date.now());
      if (check === "sync" && preset) runSyncFolders(preset);
      else if (check === "changed")
        showToast({
          style: Toast.Style.Failure,
          title: "Not synced",
          message: "The preset changed after you confirmed the sync",
        });
    });
  }, [isLoading]);

  /**
   * Executes the synchronization of folders based on the provided ID.
   *
   * @param {string | undefined} id - The identifier for the folder synchronization. If the ID is undefined, the function will return immediately.
   * @returns {Promise<void>} A promise that resolves when the folder synchronization is complete.
   */
  async function handleRunSyncFolders(id: string | undefined): Promise<void> {
    if (!id) {
      return;
    }

    if (
      await confirmAlert({
        title: "Sync Folders",
        message: "Are you sure you want to Sync Folders?",
        icon: { source: Icon.Warning, tintColor: Color.Red },
      })
    ) {
      await runSyncFolders(id as string);
    }
  }

  /**
   * Deletes a specified sync folders preset after user confirmation.
   *
   * @param {SyncFolders} sync_folders - The sync folders preset to be deleted.
   * @returns {Promise<void>} A promise that resolves when the folder is deleted.
   */
  async function handleDeleteSyncFolders(sync_folders: SyncFolders): Promise<void> {
    if (!sync_folders) {
      return;
    }

    if (
      await confirmAlert({
        title: "Delete Sync Folder",
        message: "Are you sure you want to delete this Sync Folder?",
        icon: { source: Icon.Warning, tintColor: Color.Red },
      })
    ) {
      deleteSyncFolder(sync_folders.id);

      await showToast({
        style: Toast.Style.Success,
        title: "Deleted Sync Folder",
        message: sync_folders.name,
      });
    }
  }

  return (
    <List
      isShowingDetail={!!syncFolders && syncFolders.length > 0}
      isLoading={isLoading}
      selectedItemId={isLoading ? undefined : select}
      navigationTitle="My Sync Folders"
      searchBarPlaceholder="Search your favorite Sync Folders"
      searchBarAccessory={<SyncFoldersDropdown startOnAll={!!select} onChange={setDropDownFilter} />}
    >
      {syncFolders
        ?.filter((sync_folders) => {
          if (!dropDownFilter || dropDownFilter === "all") {
            return true;
          }

          if (dropDownFilter === "never_sync") {
            return !sync_folders.last_sync;
          }

          if (dropDownFilter === "only_sync") {
            return sync_folders.last_sync;
          }

          return false;
        })
        ?.map((sync_folders) => {
          const { id, icon, name, source_folder, dest_folder, delete_dest, exclude_patterns, last_sync } = sync_folders;

          const accessories = [
            {
              tag: {
                value: last_sync || "Never",
                color: last_sync ? Color.Green : Color.Magenta,
              },
            },
          ];

          return (
            <List.Item
              key={id}
              id={id}
              icon={{
                source: icon ? Icon[icon as keyof typeof Icon] : Icon.Folder,
                tintColor: delete_dest ? Color.Orange : Color.Green,
              }}
              title={name as string}
              actions={
                <ActionPanel title="Start Sync">
                  <Action title={`Sync ${name}`} icon={Icon.Repeat} onAction={() => handleRunSyncFolders(id)} />
                  <Action.Push
                    title="Dry Run"
                    icon={Icon.Eye}
                    shortcut={{ modifiers: ["cmd"], key: "d" }}
                    target={<DryRunView syncFolder={sync_folders} />}
                  />
                  <Action.Push
                    title="Edit"
                    target={<SyncFoldersForm syncFolder={sync_folders} />}
                    onPop={mutate}
                    icon={Icon.Pencil}
                  />
                  <Action.Push
                    title="Duplicate"
                    target={<SyncFoldersForm syncFolder={{ ...sync_folders, id: undefined, name: `${name} Copy` }} />}
                    onPop={mutate}
                    icon={Icon.Duplicate}
                  />
                  <ActionPanel.Section>
                    <Action.Push
                      title="Create Sync Folders"
                      icon={Icon.Plus}
                      target={<SyncFoldersForm />}
                      onPop={mutate}
                    />
                  </ActionPanel.Section>

                  <ActionPanel.Section>
                    <Action.ShowInFinder title="Show Source Folder" path={source_folder as string} />
                    <Action.ShowInFinder title="Show Destination Folder" path={dest_folder as string} />
                  </ActionPanel.Section>

                  <Action
                    title="Delete Sync Folders"
                    style={Action.Style.Destructive}
                    icon={Icon.Trash}
                    shortcut={{ modifiers: ["ctrl"], key: "x" }}
                    onAction={() => handleDeleteSyncFolders(sync_folders)}
                  />
                </ActionPanel>
              }
              accessories={accessories}
              detail={
                <List.Item.Detail
                  metadata={
                    <List.Item.Detail.Metadata>
                      <List.Item.Detail.Metadata.Label title="Source" text={source_folder} />
                      <List.Item.Detail.Metadata.Label title="Destination" text={dest_folder} />

                      <List.Item.Detail.Metadata.TagList title="Delete">
                        <List.Item.Detail.Metadata.TagList.Item
                          text={delete_dest ? "Yes" : "No"}
                          color={delete_dest ? Color.Orange : Color.Green}
                        />
                      </List.Item.Detail.Metadata.TagList>

                      {exclude_patterns && <List.Item.Detail.Metadata.Label title="Exclude" text={exclude_patterns} />}

                      <List.Item.Detail.Metadata.TagList title="Last Sync">
                        <List.Item.Detail.Metadata.TagList.Item
                          text={lastSyncDate(last_sync)}
                          color={last_sync ? Color.Green : Color.Magenta}
                        />
                      </List.Item.Detail.Metadata.TagList>
                    </List.Item.Detail.Metadata>
                  }
                />
              }
            />
          );
        })}

      <List.EmptyView
        title="No Sync Folders found"
        description="Create a new Sync Folders by pressing the ⏎ key."
        actions={
          <ActionPanel>
            <Action.Push title="Create Sync Folders" icon={Icon.Plus} target={<SyncFoldersForm />} onPop={mutate} />
          </ActionPanel>
        }
      />
    </List>
  );
}
