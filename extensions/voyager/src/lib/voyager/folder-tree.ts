import { callBridge } from "./bridge.ts";
import type { BridgeDeps } from "./bridge.ts";
import { parseFolderPage, type FolderPage } from "./protocol.ts";

/** Detail tree limits: entries shown per page and subfolders expanded one level deeper. */
const ROOT_ITEMS = 12;
const CHILD_ITEMS = 6;
const CHILD_FOLDERS = 6;

/** Renders the beginning of a folder as a fenced tree. Reuses folder.list with one request plus one per expanded subfolder. */
export async function folderTreeMarkdown(deps: BridgeDeps, path: string): Promise<string> {
  const root = await firstPage(deps, path);
  if (!root) return "_Folder contents unavailable._";
  if (root.items.length === 0 && !root.cursor) return "_This folder is empty._";
  const lines: string[] = [`${nameOf(path)}/`];
  const shown = root.items.slice(0, ROOT_ITEMS);
  let expandedFolders = 0;
  for (const [index, item] of shown.entries()) {
    const last = index === shown.length - 1;
    lines.push(`${last ? "└──" : "├──"} ${item.name}${item.kind === "folder" ? "/" : ""}`);
    if (item.kind !== "folder" || expandedFolders >= CHILD_FOLDERS) continue;
    expandedFolders += 1;
    const nested = await firstPage(deps, item.path);
    if (!nested) continue;
    const prefix = last ? "    " : "│   ";
    const children = nested.items.slice(0, CHILD_ITEMS);
    const remainder = remainingItems(nested, CHILD_ITEMS);
    for (const [childIndex, child] of children.entries()) {
      const childLast = childIndex === children.length - 1 && !remainder;
      lines.push(`${prefix}${childLast ? "└──" : "├──"} ${child.name}`);
    }
    if (remainder) lines.push(prefix + remainder);
  }
  const remainder = remainingItems(root, ROOT_ITEMS);
  if (remainder) lines.push(remainder);
  return "```\n" + lines.join("\n") + "\n```";
}

function remainingItems(page: FolderPage, displayed: number): string | undefined {
  if (page.cursor) return "… more items";
  const remaining = page.items.length - displayed;
  return remaining > 0 ? `… ${remaining} more` : undefined;
}

function nameOf(path: string): string {
  const parts = path.split("/").filter((part) => part !== "");
  return parts[parts.length - 1] ?? path;
}

async function firstPage(deps: BridgeDeps, path: string) {
  const outcome = await callBridge("folder.list", { path }, parseFolderPage, deps);
  return outcome.kind === "ok" ? outcome.value : outcome.kind === "empty" ? { items: [] } : null;
}
