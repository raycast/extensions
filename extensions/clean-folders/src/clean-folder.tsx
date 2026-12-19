import {
  Action,
  ActionPanel,
  Color,
  Icon,
  LaunchType,
  List,
  launchCommand,
  openExtensionPreferences,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useMemo } from "react";
import { FolderInspection, getConfiguredFolders, inspectFolder } from "./folders";

async function launchCleanAll(path: string) {
  try {
    await launchCommand({
      name: "clean-all",
      type: LaunchType.UserInitiated,
      context: { folders: [path] },
    });
  } catch (error) {
    await showFailureToast(error, { title: "Could not launch Clean All" });
  }
}

function getFolderSubtitle(folder: FolderInspection): string {
  if (folder.status === "found") {
    return `${folder.entries.length} ${folder.entries.length === 1 ? "item" : "items"}`;
  }

  if (folder.status === "missing") {
    return "Not found";
  }

  return folder.message;
}

function getFolderIcon(folder: FolderInspection) {
  if (folder.status === "found") {
    return Icon.Folder;
  }

  if (folder.status === "missing") {
    return Icon.QuestionMarkCircle;
  }

  return { source: Icon.ExclamationMark, tintColor: Color.Red };
}

export default function Command() {
  const folders = useMemo(getConfiguredFolders, []);
  const { data, error, isLoading, revalidate } = usePromise(
    async (paths: string[]) => Promise.all(paths.map(inspectFolder)),
    [folders],
    { execute: folders.length > 0 },
  );

  if (folders.length === 0) {
    return (
      <List searchBarPlaceholder="Search folders...">
        <List.EmptyView
          icon={Icon.Folder}
          title="No Folders Configured"
          description="Add one or more comma-separated folder paths in extension preferences."
          actions={
            <ActionPanel>
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  if (error) {
    return (
      <List searchBarPlaceholder="Search folders...">
        <List.EmptyView
          icon={{ source: Icon.ExclamationMark, tintColor: Color.Red }}
          title="Could Not Load Folders"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search folders...">
      {data?.map((folder) => (
        <List.Item
          key={folder.path}
          title={folder.label}
          subtitle={getFolderSubtitle(folder)}
          icon={getFolderIcon(folder)}
          actions={
            <ActionPanel>
              {folder.status === "found" ? (
                <Action
                  title="Clean This Folder"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  onAction={async () => {
                    await launchCleanAll(folder.path);
                    await revalidate();
                  }}
                />
              ) : null}
              <Action
                title={folder.status === "found" ? "Reload" : "Retry"}
                icon={Icon.ArrowClockwise}
                onAction={revalidate}
              />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
