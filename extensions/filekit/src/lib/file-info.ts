import { lstat, readdir, readlink } from "node:fs/promises";
import { userInfo } from "node:os";
import { join } from "node:path";
import { formatBytes } from "./archive/entries";
import { runFile } from "./shell/run";
import { detectFileType } from "./dev/magic";
import { textStats } from "./dev/text";
import { looksBinary } from "./actions/paths";
import { extensionOf } from "./filesystem/names";
import { readFile } from "node:fs/promises";
import { listXattrs, permissionDetails, readComment } from "./macos/metadata";
import { readTags } from "./macos/tags";

export interface FolderStats {
  bytes: number;
  files: number;
  folders: number;
  truncated: boolean;
}

/** Totals a folder's contents without following symlinks. Stops after `limit` entries. */
export async function folderStats(root: string, limit = 200_000): Promise<FolderStats> {
  const stats: FolderStats = { bytes: 0, files: 0, folders: 0, truncated: false };
  const stack = [root];
  while (stack.length > 0) {
    const dir = stack.pop() as string;
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (stats.files + stats.folders >= limit) {
        stats.truncated = true;
        return stats;
      }
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        stats.folders += 1;
        stack.push(full);
      } else {
        stats.files += 1;
        stats.bytes += (await lstat(full).catch(() => undefined))?.size ?? 0;
      }
    }
  }
  return stats;
}

export function permissionString(mode: number, isDirectory: boolean, isLink: boolean): string {
  const chars = ["r", "w", "x"];
  let out = isLink ? "l" : isDirectory ? "d" : "-";
  for (let i = 8; i >= 0; i -= 1) {
    out += mode & (1 << i) ? chars[(8 - i) % 3] : "-";
  }
  return `${out} (${(mode & 0o777).toString(8).padStart(3, "0")})`;
}

const MDLS_KEYS = [
  "kMDItemKind",
  "kMDItemPixelWidth",
  "kMDItemPixelHeight",
  "kMDItemDurationSeconds",
  "kMDItemNumberOfPages",
  "kMDItemContentType",
] as const;

/** Spotlight metadata. Missing values come back as undefined. */
export async function spotlightInfo(path: string): Promise<Partial<Record<(typeof MDLS_KEYS)[number], string>>> {
  try {
    const { stdout } = await runFile("/usr/bin/mdls", ["-raw", ...MDLS_KEYS.flatMap((k) => ["-name", k]), path], {
      timeoutMs: 5000,
    });
    const values = stdout.split("\0");
    const result: Partial<Record<(typeof MDLS_KEYS)[number], string>> = {};
    MDLS_KEYS.forEach((key, i) => {
      const v = values[i]?.trim();
      if (v && v !== "(null)") {
        result[key] = v.replace(/^"|"$/g, "");
      }
    });
    return result;
  } catch {
    return {};
  }
}

export interface InfoRow {
  label: string;
  value: string;
}

export async function describeItem(path: string): Promise<InfoRow[]> {
  const info = await lstat(path);
  const isLink = info.isSymbolicLink();
  const rows: InfoRow[] = [];
  const spot = await spotlightInfo(path);
  rows.push({
    label: "Kind",
    value: spot.kMDItemKind ?? (info.isDirectory() ? "Folder" : isLink ? "Alias / Symlink" : "File"),
  });
  if (info.isDirectory()) {
    const s = await folderStats(path);
    rows.push({ label: "Size", value: `${formatBytes(s.bytes)}${s.truncated ? "+" : ""}` });
    rows.push({
      label: "Contents",
      value: `${s.files.toLocaleString()} files, ${s.folders.toLocaleString()} folders${s.truncated ? " (stopped counting)" : ""}`,
    });
  } else {
    rows.push({ label: "Size", value: `${formatBytes(info.size)} (${info.size.toLocaleString()} bytes)` });
  }
  if (isLink) {
    rows.push({ label: "Points To", value: await readlink(path) });
  }
  if (info.isFile()) {
    const magic = await detectFileType(path, extensionOf(path)).catch(() => undefined);
    if (magic)
      rows.push({
        label: "Contents",
        value: magic.extensionMatches ? magic.label : `${magic.label} (the extension suggests otherwise)`,
      });
    if (info.size <= 5 * 1024 * 1024) {
      const buf = await readFile(path).catch(() => undefined);
      if (buf && buf.length && !looksBinary(buf.subarray(0, 8192))) {
        const t = textStats(buf);
        rows.push({
          label: "Text",
          value: `${t.lines.toLocaleString()} lines · ${t.words.toLocaleString()} words · ${t.characters.toLocaleString()} characters`,
        });
        rows.push({ label: "Encoding", value: `${t.encoding} · ${t.lineEnding.toUpperCase()} line endings` });
      }
    }
  }
  if (spot.kMDItemPixelWidth && spot.kMDItemPixelHeight) {
    rows.push({ label: "Dimensions", value: `${spot.kMDItemPixelWidth} × ${spot.kMDItemPixelHeight}` });
  }
  if (spot.kMDItemDurationSeconds) {
    const total = Math.round(Number(spot.kMDItemDurationSeconds));
    rows.push({ label: "Duration", value: `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}` });
  }
  if (spot.kMDItemNumberOfPages) {
    rows.push({ label: "Pages", value: spot.kMDItemNumberOfPages });
  }
  rows.push({ label: "Created", value: info.birthtime.toLocaleString() });
  rows.push({ label: "Modified", value: info.mtime.toLocaleString() });
  rows.push({ label: "Permissions", value: permissionString(info.mode, info.isDirectory(), isLink) });
  const perms = await permissionDetails(path).catch(() => undefined);
  if (perms) rows.push({ label: "Owner and Group", value: `${perms.owner}:${perms.group}` });
  if (perms?.acl.length) rows.push({ label: "Access Control", value: perms.acl.join("; ") });
  const tags = (await readTags([path]).catch(() => ({}) as Record<string, string[]>))[path] ?? [];
  if (tags.length) rows.push({ label: "Tags", value: tags.join(", ") });
  const comment = await readComment(path);
  if (comment) rows.push({ label: "Comment", value: comment });
  const xattrs = await listXattrs(path);
  if (xattrs.length)
    rows.push({ label: "Extended Attributes", value: xattrs.map((x) => `${x.name} (${x.bytes} B)`).join(", ") });
  rows.push({
    label: "Owner",
    value: info.uid === userInfo().uid ? `${userInfo().username} (you)` : `uid ${info.uid}`,
  });
  if (spot.kMDItemContentType) {
    rows.push({ label: "Type Identifier", value: spot.kMDItemContentType });
  }
  rows.push({ label: "Path", value: path });
  return rows;
}
