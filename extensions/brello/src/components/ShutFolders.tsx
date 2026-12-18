import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { readdir } from "fs/promises";
import { homedir } from "os";
import { join } from "path";

/** System Settings ▸ Privacy & Security ▸ Files & Folders, where Raycast's folders are turned on. */
export const FILES_AND_FOLDERS = "x-apple.systempreferences:com.apple.preference.security?Privacy_FilesAndFolders";

export type Folder = "Desktop" | "Documents" | "Downloads";

/**
 * The folders macOS keeps shut to Raycast. Brello's helper runs as Raycast's, so it can read only what Raycast may: a folder
 * turned off for Raycast is left out of every answer with no error. Opening each one here asks macOS for it the first time.
 */
export async function shutFolders(folders: Folder[]): Promise<Folder[]> {
  const shut: Folder[] = [];
  for (const folder of folders) {
    try {
      await readdir(join(homedir(), folder));
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === "EPERM" || code === "EACCES") shut.push(folder);
    }
  }
  return shut;
}

function list(folders: Folder[]): string {
  if (folders.length <= 1) return folders.join("");
  return `${folders.slice(0, -1).join(", ")} and ${folders[folders.length - 1]}`;
}

/** Which of `folders` Raycast can't open, read once when the command opens; checked again on Check Again, which the command
 * pairs with asking Brello again, so files in a folder just turned on show at once. */
export function useShutFolders(folders: Folder[]) {
  const { data, revalidate } = useCachedPromise(shutFolders, [folders]);
  return { shut: data ?? [], recheck: revalidate };
}

/** The setting that lets Raycast read the folders, and Check Again, which also asks Brello again. */
export function ShutFoldersActions({ recheck }: { recheck: () => void }) {
  return (
    <ActionPanel>
      <Action.Open title="Open Files & Folders Settings" icon={Icon.Gear} target={FILES_AND_FOLDERS} />
      <Action title="Check Again" icon={Icon.ArrowClockwise} onAction={recheck} />
    </ActionPanel>
  );
}

/** One row that says which folders were left out, and opens the setting that lets Raycast read them. */
export function ShutFoldersSection({ shut, recheck }: { shut: Folder[]; recheck: () => void }) {
  if (shut.length === 0) return null;
  const them = shut.length === 1 ? "it" : "them";
  return (
    <List.Section title="Left Out">
      <List.Item
        icon={Icon.Lock}
        title={`Raycast Can't Open Your ${list(shut)}`}
        subtitle={`Turn ${them} on for Raycast in System Settings to include ${them}`}
        actions={<ShutFoldersActions recheck={recheck} />}
      />
    </List.Section>
  );
}

/** The same, as a sentence for an empty list. */
export function shutSentence(shut: Folder[]): string | undefined {
  if (shut.length === 0) return undefined;
  return `Raycast can't open your ${list(shut)}, so ${shut.length === 1 ? "it was" : "they were"} left out. Turn ${shut.length === 1 ? "it" : "them"} on for Raycast in System Settings ▸ Privacy & Security ▸ Files & Folders.`;
}
