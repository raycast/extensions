import { callBridge } from "./bridge.ts";
import type { BridgeDeps } from "./bridge.ts";
import { parseFolderPage } from "./protocol.ts";

/** Detail tree limits: entries shown per page and subfolders expanded one level deeper. */
const ROOT_ITEMS = 12;
const CHILD_ITEMS = 6;
const CHILD_FOLDERS = 6;

/** Renders the beginning of a folder as a fenced tree. Reuses folder.list with one request plus one per expanded subfolder. */
export async function folderTreeMarkdown(deps: BridgeDeps, path: string): Promise<string> {
  const root = await firstPage(deps, path);
  if (!root) return "_Folder contents unavailable._";
  if (root.length === 0) return "_This folder is empty._";
  const lines: string[] = [`${nameOf(path)}/`];
  const folders = root.filter((item) => item.kind === "folder").slice(0, CHILD_FOLDERS);
  const shown = root.slice(0, ROOT_ITEMS);
  const folderPaths = new Set(folders.map((item) => item.path));
  const children = new Map<string, Awaited<ReturnType<typeof firstPage>>>();
  for (const folder of folders) {
    children.set(folder.path, await firstPage(deps, folder.path));
  }
  for (const [index, item] of shown.entries()) {
    const last = index === shown.length - 1;
    lines.push(`${last ? "└──" : "├──"} ${item.name}${item.kind === "folder" ? "/" : ""}`);
    if (item.kind === "folder" && folderPaths.has(item.path)) {
      const nested = children.get(item.path);
      if (nested && nested.length > 0) {
        for (const [childIndex, child] of nested.slice(0, CHILD_ITEMS).entries()) {
          const childLast = childIndex === Math.min(nested.length, CHILD_ITEMS) - 1 && nested.length <= CHILD_ITEMS;
          lines.push(`${last ? "    " : "│   "}${childLast ? "└──" : "├──"} ${child.name}`);
        }
        if (nested.length > CHILD_ITEMS) {
          lines.push(`${last ? "    " : "│   "}… ${nested.length - CHILD_ITEMS} more`);
        }
      }
    }
  }
  if (root.length > ROOT_ITEMS) {
    lines.push(`… ${root.length - ROOT_ITEMS} more`);
  }
  return "```\n" + lines.join("\n") + "\n```";
}

function nameOf(path: string): string {
  const parts = path.split("/").filter((part) => part !== "");
  return parts[parts.length - 1] ?? path;
}

async function firstPage(deps: BridgeDeps, path: string) {
  const outcome = await callBridge("folder.list", { path }, parseFolderPage, deps);
  return outcome.kind === "ok" ? outcome.value.items : null;
}
