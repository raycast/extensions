import { existsSync, promises as fs, readFileSync } from "fs";
import os from "os";
import path from "path";
import { getFilePaths } from "./file/file.service";

/** The folder tasks live in: any local folder, an iCloud Drive folder, or an Obsidian vault. */
export interface TaskRoot {
  /** Folder name, for display */
  name: string;
  /** Absolute path */
  path: string;
}

/** Expands a leading `~` so a typed path works as well as a picked one. */
export function expandHome(p: string): string {
  return p === "~" || p.startsWith("~/") ? path.join(os.homedir(), p.slice(1)) : p;
}

export async function resolveTaskRoot(folder: string): Promise<TaskRoot> {
  if (!folder.trim()) throw new Error("No tasks folder set. Choose one in the extension preferences.");
  const abs = path.resolve(expandHome(folder.trim()));
  const stat = await fs.stat(abs).catch(() => undefined);
  if (!stat?.isDirectory()) throw new Error(`Tasks folder not found: ${abs}`);
  return { name: path.basename(abs), path: abs };
}

/** Folders Obsidian is told to ignore (Settings > Files and links), when the folder is a vault root. */
function obsidianIgnoredFolders(rootPath: string): string[] {
  const appJson = path.join(rootPath, ".obsidian", "app.json");
  if (!existsSync(appJson)) return [];
  try {
    const filters = JSON.parse(readFileSync(appJson, "utf8"))["userIgnoreFilters"];
    return Array.isArray(filters) ? filters : [];
  } catch {
    return [];
  }
}

/** Every Markdown file under the folder, minus excluded folders (and Obsidian's ignored ones, if any). */
export function getMarkdownFilePaths(rootPath: string, excludedFolders: string[] = []): Promise<string[]> {
  return getFilePaths({
    path: rootPath,
    excludedFolders: [...excludedFolders, ...obsidianIgnoredFolders(rootPath)],
    includedFileExtensions: [".md"],
  });
}
