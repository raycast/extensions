import { Action, ActionPanel, Icon, List, useNavigation } from "@raycast/api";
import { Dirent } from "fs";
import { readdir, realpath } from "fs/promises";
import path from "path";
import { useEffect, useState } from "react";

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
  const [entries, setEntries] = useState<Dirent[] | null>();
  const [search, setSearch] = useState("");

  useEffect(() => {
    let active = true;
    readFolder(vaultPath, folder).then(
      (items) => active && setEntries(items),
      () => active && setEntries(null)
    );
    return () => {
      active = false;
    };
  }, [vaultPath, folder]);

  function navigate(next: string) {
    setEntries(undefined);
    setSearch("");
    setFolder(next);
  }

  function select(title?: string) {
    onSelect(folder, title);
    pop();
  }

  return (
    <List
      isLoading={entries === undefined}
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
      {entries === null && <List.Item title="Could not read this folder" icon={Icon.ExclamationMark} />}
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
