import { Action, ActionPanel, Icon, List, useNavigation } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { readdir, realpath } from "fs/promises";
import path from "path";
import { useState } from "react";

async function readFolder(vaultPath: string, folder: string) {
  const root = await realpath(vaultPath);
  const directory = path.join(root, folder);
  if ((await realpath(directory)) !== directory) throw new Error("Folder changed");

  const entries = await readdir(directory, { withFileTypes: true });
  return entries
    .filter(
      (entry) => !entry.name.startsWith(".") && (entry.isDirectory() || (entry.isFile() && /\.md$/i.test(entry.name)))
    )
    .sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name));
}

export function DestinationPicker({
  vaultPath,
  onSelect,
}: {
  vaultPath: string;
  onSelect: (folder: string, title?: string) => void;
}) {
  const { pop } = useNavigation();
  const [folder, setFolder] = useState("");
  const [search, setSearch] = useState("");
  const { data, isLoading, error, revalidate } = usePromise(readFolder, [vaultPath, folder]);
  const entries = isLoading || error ? undefined : data;

  function navigate(next: string) {
    setSearch("");
    setFolder(next);
  }

  function select(title?: string) {
    onSelect(folder, title);
    pop();
  }

  return (
    <List
      isLoading={isLoading}
      navigationTitle={folder || "Vault Root"}
      searchBarPlaceholder="Filter notes and folders…"
      searchText={search}
      onSearchTextChange={setSearch}
      filtering
    >
      {folder && (
        <List.Item
          title="Parent Folder"
          icon={Icon.ArrowUp}
          actions={
            <ActionPanel>
              <Action title="Go Up" onAction={() => navigate(folder.split("/").slice(0, -1).join("/"))} />
            </ActionPanel>
          }
        />
      )}
      {error && !isLoading && (
        <List.Item
          title="Could not read this folder"
          subtitle={error.message}
          icon={Icon.ExclamationMark}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      )}
      {entries && (
        <List.Item
          title="Use This Folder"
          subtitle={folder || "Vault Root"}
          icon={Icon.Folder}
          actions={
            <ActionPanel>
              <Action title="Choose Folder" onAction={() => select()} />
            </ActionPanel>
          }
        />
      )}
      {entries?.map((entry) => (
        <List.Item
          key={entry.name}
          title={entry.name}
          icon={entry.isDirectory() ? Icon.Folder : Icon.Document}
          actions={
            <ActionPanel>
              {entry.isDirectory() ? (
                <Action title="Open Folder" onAction={() => navigate(path.posix.join(folder, entry.name))} />
              ) : (
                <Action title="Choose Note" onAction={() => select(entry.name)} />
              )}
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
