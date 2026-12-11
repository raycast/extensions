import { Dirent } from "fs";
import { readdir, stat } from "fs/promises";
import { join } from "path";

export type ShareSortMode = "name" | "modified" | "created" | "size";

export type ShareDirEntry = {
  name: string;
  absolutePath: string;
  relativePath: string;
  isDirectory: boolean;
  modifiedAt?: number;
  createdAt?: number;
  size?: number;
};

export function skipShareEntryName(name: string): boolean {
  if (name === "." || name === "..") return true;
  if (name === ".DS_Store" || name.startsWith("._")) return true;
  if (name === "#recycle" || name === "@eaDir" || name === ".TemporaryItems") return true;
  return false;
}

export async function listShareDirectory(
  volumePath: string,
  relativePath = "",
  sortMode: ShareSortMode = "name",
): Promise<ShareDirEntry[]> {
  const absRoot = relativePath ? join(volumePath, relativePath) : volumePath;
  const raw = await readdir(absRoot, { withFileTypes: true });
  const visible = raw.filter((e: Dirent) => !skipShareEntryName(e.name));
  const entries = await Promise.all(
    visible.map(async (e) => {
      const rel = relativePath ? `${relativePath}/${e.name}` : e.name;
      const absolutePath = join(absRoot, e.name);
      if (sortMode === "name") {
        return { name: e.name, absolutePath, relativePath: rel, isDirectory: e.isDirectory() };
      }
      try {
        const details = await stat(absolutePath);
        return {
          name: e.name,
          absolutePath,
          relativePath: rel,
          isDirectory: e.isDirectory(),
          modifiedAt: details.mtimeMs,
          createdAt: details.birthtimeMs,
          size: details.size,
        };
      } catch {
        return { name: e.name, absolutePath, relativePath: rel, isDirectory: e.isDirectory() };
      }
    }),
  );

  return entries.sort((a, b) => {
    if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
    if (sortMode === "modified") return (b.modifiedAt ?? 0) - (a.modifiedAt ?? 0) || a.name.localeCompare(b.name);
    if (sortMode === "created") return (b.createdAt ?? 0) - (a.createdAt ?? 0) || a.name.localeCompare(b.name);
    if (sortMode === "size") return (b.size ?? 0) - (a.size ?? 0) || a.name.localeCompare(b.name);
    return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
  });
}
