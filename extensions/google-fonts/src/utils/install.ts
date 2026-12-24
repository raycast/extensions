import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join } from "node:path";
import type { Family } from "../types/catalog";
import { parseGoogleJson } from "./urls";

const TIMEOUT_MS = 60_000;
export const USER_FONTS_DIR = join(homedir(), "Library", "Fonts");
export const SYSTEM_FONTS_DIR = "/Library/Fonts";

export const canInstall = process.platform === "darwin";

type Manifest = {
  files: { filename: string; contents: string }[];
  fileRefs: { filename: string; url: string }[];
};

/** fonts.google.com's own download manifest: gstatic URLs for every file in the family's zip, plus license text. */
export async function fetchManifest(family: Pick<Family, "family">, signal?: AbortSignal): Promise<Manifest> {
  const url = `https://fonts.google.com/download/list?family=${encodeURIComponent(family.family)}`;
  const res = await fetch(url, { signal: signal ?? AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`fonts.google.com returned HTTP ${res.status} for ${family.family}'s files`);
  const body = parseGoogleJson(await res.text()) as { manifest?: Partial<Manifest> };
  const fileRefs = body.manifest?.fileRefs;
  if (!Array.isArray(fileRefs) || fileRefs.length === 0) throw new Error(`No font files listed for ${family.family}`);
  return { files: body.manifest?.files ?? [], fileRefs };
}

export async function download(url: string): Promise<Buffer> {
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`fonts.gstatic.com returned HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

/**
 * A manifest path we are willing to write: relative, no `..`, no backslashes. The manifest comes from
 * fonts.google.com, but it decides where files land on disk, so it is not trusted blindly.
 */
export function safeRelative(filename: string): string {
  const parts = filename.split("/");
  if (
    !filename ||
    filename.includes("\\") ||
    isAbsolute(filename) ||
    parts.some((p) => p === "" || p === "." || p === "..")
  ) {
    throw new Error(`Refusing an unexpected file path in the download list: ${filename}`);
  }
  return filename;
}

/** A folder name for a family: path separators and leading dots removed. */
export const folderName = (family: Family | string) =>
  (typeof family === "string" ? family : family.family).replace(/[/\\:]/g, "-").replace(/^\.+/, "") || "Font";

/** First `name`, then `name (2)`, `name (3)`… that does not exist yet. */
function freshFolder(directory: string, name: string): string {
  for (let n = 1; ; n++) {
    const candidate = join(directory, n === 1 ? name : `${name} (${n})`);
    if (!existsSync(candidate)) return candidate;
  }
}

/**
 * Everything in the family's zip, unzipped: variable + static files, license, README. Downloads it all
 * first, then writes into a new folder (`Family (2)` if `Family` exists). Returns the folder.
 */
export async function downloadFamily(family: Family, directory: string): Promise<string> {
  const manifest = await fetchManifest(family);
  const texts = manifest.files.map((f) => ({ path: safeRelative(f.filename), data: f.contents }));
  const refs = manifest.fileRefs.map((r) => ({ path: safeRelative(r.filename), url: r.url }));
  const binaries = await Promise.all(refs.map((r) => download(r.url)));

  const folder = freshFolder(directory, folderName(family));
  const entries = [...texts, ...refs.map((r, i) => ({ path: r.path, data: binaries[i] }))];
  try {
    for (const entry of entries) {
      const target = join(folder, entry.path);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, entry.data);
    }
  } catch (error) {
    rmSync(folder, { recursive: true, force: true });
    throw error;
  }
  return folder;
}

/** Expands `~` and `~/…` only; `~other/…` is left as written. */
export function expandHome(path: string): string {
  if (path === "~") return homedir();
  return path.startsWith("~/") ? join(homedir(), path.slice(2)) : path;
}
