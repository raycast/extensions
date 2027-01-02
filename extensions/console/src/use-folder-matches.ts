import path from "node:path";
import { usePromise } from "@raycast/utils";
import { listFolders, resolveQuery } from "./lib/folders.ts";

async function readFolder(folder: string, showHidden: boolean) {
  return { folder, names: await listFolders(folder, showHidden) };
}

/** Folders that match what is typed, as full paths. Nothing is read while `query` is undefined. */
export function useFolderMatches(query: string | undefined, open: string) {
  const { folder, filter } = resolveQuery(query ?? "", open);
  const isActive = query !== undefined;
  const { data, error } = usePromise(readFolder, [folder, filter.startsWith(".")], {
    execute: isActive,
    onError: () => {}, // A path that does not exist yet is normal while typing.
  });

  // Right after the folder changes, `data` still belongs to the previous one.
  const names = data?.folder === folder ? data.names : undefined;
  const isLoading = isActive && !names && !error;

  const text = filter.toLowerCase();
  const startsWith = (name: string) => Number(name.toLowerCase().startsWith(text));
  const matches = (isActive && !error ? (names ?? []) : [])
    .filter((name) => name.toLowerCase().includes(text))
    .sort((a, b) => startsWith(b) - startsWith(a))
    .map((name) => path.join(folder, name));
  return { folder, filter, matches, error, isLoading };
}
