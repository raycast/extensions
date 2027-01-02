import { lstat, open, readdir, realpath } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import type { DiscoveredScriptCommand } from "../domain/catalog";
import { isPathInside } from "../utils/paths";
import { collapseWhitespace, slugify, truncate } from "../utils/strings";

const METADATA_BYTES = 16 * 1024;
const MAX_SCRIPT_FILES = 1_000;
const MAX_DEPTH = 5;
const MAX_TITLE_LENGTH = 200;

const SCRIPT_EXTENSIONS = new Set([
  "",
  ".sh",
  ".bash",
  ".zsh",
  ".fish",
  ".py",
  ".rb",
  ".js",
  ".mjs",
  ".cjs",
  ".ts",
  ".swift",
  ".applescript",
  ".scpt",
  ".ps1",
  ".php",
  ".pl",
  ".lua",
  ".dart",
  ".go",
  ".rs",
  ".kt",
  ".java",
  ".r",
  ".jl",
]);

const MODES = new Set(["fullOutput", "compact", "silent", "inline"]);

export interface ScriptMetadata {
  schemaVersion: string;
  title: string;
  mode: string;
  description: string;
  packageName?: string;
  icon?: string;
}

export type ScriptMetadataResult = { ok: true; metadata: ScriptMetadata } | { ok: false; error: string };

function metadataValue(entry: string): { key: string; value: string } | null {
  const match = entry.match(/^\s*(?:#|\/\/|--|;)\s*@raycast\.([A-Za-z0-9]+)\s+(.+?)\s*$/);
  if (!match || !match[1] || !match[2]) return null;
  return { key: match[1].toLocaleLowerCase(), value: match[2] };
}

export function parseScriptMetadata(content: string): ScriptMetadataResult {
  const values = new Map<string, string>();
  const lines = content.split(/\r?\n/).slice(0, 80);
  for (const line of lines) {
    const parsed = metadataValue(line);
    if (!parsed) continue;
    if (!values.has(parsed.key)) values.set(parsed.key, parsed.value);
  }

  const schemaVersion = values.get("schemaversion")?.trim();
  const title = values.get("title")?.trim();
  const mode = values.get("mode")?.trim();
  if (schemaVersion !== "1") {
    return { ok: false, error: "The file has no @raycast.schemaVersion 1 metadata." };
  }
  if (!title) return { ok: false, error: "The file has no @raycast.title metadata." };
  if (!mode || !MODES.has(mode)) {
    return { ok: false, error: "The file has no valid @raycast.mode metadata." };
  }

  return {
    ok: true,
    metadata: {
      schemaVersion,
      title: truncate(collapseWhitespace(title), MAX_TITLE_LENGTH),
      mode,
      description: truncate(collapseWhitespace(values.get("description") ?? ""), 500),
      packageName: values.get("packagename")
        ? truncate(collapseWhitespace(values.get("packagename")!), 100)
        : undefined,
      icon: values.get("icon") ? collapseWhitespace(values.get("icon")!) : undefined,
    },
  };
}

async function readPrefix(path: string, bytes: number): Promise<string> {
  const handle = await open(path, "r");
  try {
    const buffer = Buffer.alloc(bytes);
    const { bytesRead } = await handle.read(buffer, 0, bytes, 0);
    return buffer.subarray(0, bytesRead).toString("utf8");
  } finally {
    await handle.close();
  }
}

function isExecutable(mode: number): boolean {
  return (mode & 0o111) !== 0;
}

function supportedExtension(path: string): boolean {
  return SCRIPT_EXTENSIONS.has(extname(path).toLocaleLowerCase());
}

export interface InspectScriptResult {
  ok: boolean;
  script?: DiscoveredScriptCommand;
  error?: string;
}

export async function inspectScriptCommand(path: string): Promise<InspectScriptResult> {
  let fileInfo;
  try {
    fileInfo = await lstat(path);
  } catch {
    return { ok: false, error: "The script file does not exist." };
  }
  if (fileInfo.isSymbolicLink() || !fileInfo.isFile()) {
    return { ok: false, error: "Choose a regular script file, not a symlink or directory." };
  }
  if (!supportedExtension(path)) {
    return { ok: false, error: "This file type is not supported as a Raycast script command." };
  }
  if (!isExecutable(fileInfo.mode)) {
    return { ok: false, error: "The script file is not executable. Run chmod +x on it first." };
  }
  try {
    const content = await readPrefix(path, METADATA_BYTES);
    const metadata = parseScriptMetadata(content);
    if (!metadata.ok) return { ok: false, error: metadata.error };
    const commandSlug = slugify(metadata.metadata.title) || slugify(basename(path, extname(path))) || "script-command";
    return {
      ok: true,
      script: {
        id: path,
        path,
        title: metadata.metadata.title,
        description: metadata.metadata.description,
        packageName: metadata.metadata.packageName,
        icon: metadata.metadata.icon,
        mode: metadata.metadata.mode,
        commandSlug,
        duplicateSlug: false,
      },
    };
  } catch {
    return { ok: false, error: "The script file could not be read." };
  }
}

export interface ScriptDiscoveryOptions {
  maxDepth?: number;
  maxFiles?: number;
}

export interface ScriptDiscoveryResult {
  scripts: DiscoveredScriptCommand[];
  warnings: string[];
}

/**
 * Recursively scans the default Raycast script directory for executable script
 * commands. Files are only read (first 16 KB); nothing is executed or modified.
 */
export async function discoverScriptCommands(
  root: string,
  options: ScriptDiscoveryOptions = {},
): Promise<ScriptDiscoveryResult> {
  const warnings: string[] = [];
  let realRoot: string;
  try {
    realRoot = await realpath(root);
  } catch {
    return { scripts: [], warnings: [] };
  }

  const maxDepth = options.maxDepth ?? MAX_DEPTH;
  const maxFiles = options.maxFiles ?? MAX_SCRIPT_FILES;
  const files: string[] = [];

  async function walk(directory: string, depth: number): Promise<void> {
    if (depth > maxDepth || files.length >= maxFiles) return;
    let entries;
    try {
      entries = await readdir(directory, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (files.length >= maxFiles) return;
      if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
      const entryPath = join(directory, entry.name);
      if (entry.isDirectory()) {
        await walk(entryPath, depth + 1);
        continue;
      }
      if (!entry.isFile()) continue;
      if (!supportedExtension(entryPath)) continue;
      if (entry.name.includes(".template.")) continue;
      try {
        const realFile = await realpath(entryPath);
        if (!isPathInside(realRoot, realFile)) continue;
        const info = await lstat(realFile);
        if (!info.isFile() || !isExecutable(info.mode)) continue;
        files.push(realFile);
      } catch {
        // Ignore unreadable entries in the scan.
      }
    }
  }

  await walk(realRoot, 0);

  const scripts: DiscoveredScriptCommand[] = [];
  for (const path of files) {
    const inspected = await inspectScriptCommand(path);
    if (inspected.ok && inspected.script) scripts.push(inspected.script);
  }

  const slugCounts = new Map<string, number>();
  for (const script of scripts) {
    slugCounts.set(script.commandSlug, (slugCounts.get(script.commandSlug) ?? 0) + 1);
  }
  for (const script of scripts) {
    script.duplicateSlug = (slugCounts.get(script.commandSlug) ?? 0) > 1;
  }

  scripts.sort((a, b) => (a.packageName ?? "").localeCompare(b.packageName ?? "") || a.title.localeCompare(b.title));
  if (scripts.some((script) => script.duplicateSlug)) {
    warnings.push("Some script commands share a title slug; duplicate commands were not auto-added to sections.");
  }
  return { scripts, warnings };
}
