import { basename } from "path";
import { EntryLike } from "./types";
import { isFolderEntry, isWorkspaceEntry } from "./utils";

export function listProjects(entries: EntryLike[], query?: string) {
  const search = query?.trim().toLowerCase();
  const projects = [];

  for (const entry of entries) {
    const uri =
      entry &&
      ("folderUri" in entry ? entry.folderUri : "workspace" in entry ? entry.workspace?.configPath : undefined);
    if (!uri) continue;

    let url: URL;
    let path: string;
    try {
      url = new URL(uri);
      path = decodeURIComponent(url.pathname);
    } catch {
      continue;
    }

    const remote = url.protocol === "vscode-remote:" && url.host && uri.startsWith("vscode-remote://");
    const local = url.protocol === "file:" && (isFolderEntry(entry) || isWorkspaceEntry(entry));
    if (!remote && !local) continue;
    if (!search || `${url.host}${path}`.toLowerCase().includes(search)) {
      projects.push({ name: basename(path), uri });
    }
  }

  return projects;
}
