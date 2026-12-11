import { existsSync } from "fs";
import path from "path";

/** Where Show/Open actions take you. */
export type OpenWith = "default" | "obsidian" | "obsidianAdvancedUri" | "vscode" | "cursor" | "zed";

export const OPENER_NAMES: Record<OpenWith, string | undefined> = {
  default: undefined,
  obsidian: "Obsidian",
  obsidianAdvancedUri: "Obsidian",
  vscode: "VS Code",
  cursor: "Cursor",
  zed: "Zed",
};

export function parseOpenWith(value: unknown): OpenWith {
  return typeof value === "string" && value in OPENER_NAMES ? (value as OpenWith) : "default";
}

// Rows compute their open URL on every render; cache the walk up the tree per folder.
const vaultCache = new Map<string, { name: string; path: string } | undefined>();

/** Nearest folder at or above `file` holding `.obsidian`: the vault root, whose name is its folder name. */
export function findObsidianVault(file: string): { name: string; path: string } | undefined {
  const start = path.dirname(file);
  if (vaultCache.has(start)) return vaultCache.get(start);
  let dir = start;
  let vault: { name: string; path: string } | undefined;
  for (;;) {
    if (existsSync(path.join(dir, ".obsidian"))) {
      vault = { name: path.basename(dir), path: dir };
      break;
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  vaultCache.set(start, vault);
  return vault;
}

function query(params: Record<string, string>): string {
  return new URLSearchParams(params).toString().replace(/\+/g, "%20");
}

/** Editors take `scheme://file/<path>:<line>`; each path segment is percent-encoded (iCloud paths have spaces and `~`). */
function editorUrl(scheme: string, file: string, line?: number): string {
  const encoded = file.split(path.sep).map(encodeURIComponent).join("/");
  return `${scheme}://file${encoded.startsWith("/") ? "" : "/"}${encoded}${line ? `:${line}:1` : ""}`;
}

/**
 * Path or URL that opens `file` (absolute), at `line` (1-based) where the app supports it.
 * Obsidian needs the file inside a vault; outside one it falls back to the default app.
 */
export function openTarget(openWith: OpenWith, file: string, line?: number): string {
  if (openWith === "obsidian" || openWith === "obsidianAdvancedUri") {
    const vault = findObsidianVault(file);
    if (!vault) return file;
    const relative = path.relative(vault.path, file).split(path.sep).join("/");
    if (openWith === "obsidianAdvancedUri" && line)
      return `obsidian://advanced-uri?${query({ vault: vault.name, filepath: relative, line: String(line) })}`;
    return `obsidian://open?${query({ vault: vault.name, file: relative })}`;
  }
  if (openWith === "vscode" || openWith === "cursor" || openWith === "zed") return editorUrl(openWith, file, line);
  return file;
}
