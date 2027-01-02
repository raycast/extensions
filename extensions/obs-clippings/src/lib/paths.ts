import path from "node:path";
import { promises as fs } from "node:fs";

// Characters Windows forbids in file names, plus ASCII control characters.
// eslint-disable-next-line no-control-regex
const INVALID_CHARS = /[<>:"/\\|?*\u0000-\u001F]/;

// Device names Windows reserves regardless of extension ("CON", "nul.md", "COM1.txt"...).
const RESERVED_NAMES = /^(CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|COM[0-9¹²³]|LPT[0-9¹²³])$/i;

// Leaves room for the vault path within Windows' 260-character path limit.
const MAX_NAME_LENGTH = 200;

const MAX_COLLISION_SUFFIX = 999;

// A file name can take 255 bytes of UTF-8 on macOS and Linux, and 255 UTF-16 units on Windows.
// A name never has more UTF-16 units than UTF-8 bytes, so the byte count covers both.
// The longest suffix a clipping can get is taken off first.
const MAX_NAME_BYTES = 255 - Buffer.byteLength(` (${MAX_COLLISION_SUFFIX}).md`, "utf8");

/**
 * Returns a reason the name can't be used as a file or folder name, or undefined if it's fine.
 * The rules are applied on every platform so a vault synced between macOS and Windows stays readable on both.
 */
export function validateFileName(name: string): string | undefined {
  if (!name.trim()) return "Name is empty.";
  if (INVALID_CHARS.test(name)) return "Name can't contain < > : \" / \\ | ? * or control characters.";
  if (/[. ]$/.test(name)) return "Name can't end with a dot or a space.";
  if (name.length > MAX_NAME_LENGTH) return `Name is longer than ${MAX_NAME_LENGTH} characters.`;
  const bytes = Buffer.byteLength(name, "utf8");
  if (bytes > MAX_NAME_BYTES) {
    return `Name is too long: it takes ${bytes} bytes and a file name allows ${MAX_NAME_BYTES}. Accented and non-Latin characters take 2 to 4 bytes each.`;
  }

  // Windows ignores everything after the first dot (and trailing spaces before it) when matching device names.
  const stem = name.split(".")[0].trimEnd();
  if (RESERVED_NAMES.test(stem)) return `"${stem}" is a name reserved by Windows.`;

  return undefined;
}

/** Strips a trailing ".md" the user may have typed, since one is always added. */
export function normalizeTitle(title: string): string {
  return title.trim().replace(/\.md$/i, "");
}

/** Splits a sub-folder such as "Reading/Articles" or "Reading\Articles" into validated segments. */
export function parseSubFolder(subFolder: string | undefined): { segments: string[]; error?: string } {
  const trimmed = (subFolder ?? "").trim();
  if (!trimmed) return { segments: [] };

  if (path.isAbsolute(trimmed) || /^[a-zA-Z]:/.test(trimmed)) {
    return { segments: [], error: "Sub-folder must be relative to the vault clipping location." };
  }

  const segments = trimmed.split(/[\\/]+/).filter((segment) => segment.length > 0);
  for (const segment of segments) {
    if (segment === "." || segment === "..") {
      return { segments: [], error: "Sub-folder can't contain '.' or '..'." };
    }
    const error = validateFileName(segment);
    if (error) return { segments: [], error: `Folder "${segment}": ${error}` };
  }
  return { segments };
}

/** Joins the vault root and sub-folder segments, refusing any result outside the vault root. */
export function resolveClippingFolder(vaultRoot: string, segments: string[]): string {
  const root = path.resolve(vaultRoot);
  const folder = path.join(root, ...segments);
  const relative = path.relative(root, folder);
  // Only the parent segment itself leaves the root; a folder such as "..notes" doesn't.
  if (relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    throw new Error("Sub-folder resolves outside the vault clipping location.");
  }
  return folder;
}

/**
 * Writes `<title>.md` in the folder, or `<title> (1).md`, `<title> (2).md`... if that name is taken.
 * The "wx" flag makes the existence check and the write one atomic step, so an existing clipping
 * is never overwritten, including on case-insensitive file systems.
 */
export async function writeUniqueFile(folder: string, title: string, content: string): Promise<string> {
  for (let n = 0; n <= MAX_COLLISION_SUFFIX; n++) {
    const fileName = n === 0 ? `${title}.md` : `${title} (${n}).md`;
    const filePath = path.join(folder, fileName);
    try {
      await fs.writeFile(filePath, content, { encoding: "utf8", flag: "wx" });
      return filePath;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
  }
  throw new Error(`Too many clippings named "${title}" in this folder.`);
}
