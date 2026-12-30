import { open, showInFinder } from "@raycast/api";
import { lstat, realpath, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, join, relative, sep } from "node:path";
import { linkingUrl } from "../deeplink";
import { Link, LinkingError } from "../link";

export function cloudStorage() {
  return join(homedir(), "Library", "CloudStorage");
}

export function driveKey(name: string) {
  return name.normalize("NFC").toLowerCase().replace(/\s+/g, "");
}

export function validPart(value: string) {
  return !!value && value !== "." && value !== ".." && !/[/\\\p{Cc}]/u.test(value);
}

function validRoot(name: string) {
  return validPart(name) && /^onedrive-.+/.test(driveKey(name));
}

function inside(root: string, file: string) {
  const path = relative(root, file);
  return path !== ".." && !path.startsWith(".." + sep) && !isAbsolute(path);
}

export function oneDriveLink(link: Link): Link | undefined {
  if (link.kind !== "file" && link.kind !== "folder") return;
  const [root, ...parts] = relative(cloudStorage(), link.absolutePath).split(sep);
  if (!validRoot(root) || !parts.every(validPart)) return;
  const path = parts.join("/");
  return { ...link, url: linkingUrl({ kind: "onedrive", root, path }) };
}

export async function openOneDriveItem(context: unknown) {
  const { kind, root, path } = (context ?? {}) as Record<string, unknown>;
  if (
    kind !== "onedrive" ||
    typeof root !== "string" ||
    !validRoot(root) ||
    typeof path !== "string" ||
    (path && !path.split("/").every(validPart))
  ) {
    throw new LinkingError("This OneDrive link is invalid.");
  }

  const folder = join(cloudStorage(), root);
  // A link may come from outside Raycast. Resolve both paths before checking for symlink escapes.
  const physicalRoot = (await lstat(folder).catch(() => undefined))?.isDirectory();
  const base = physicalRoot && (await realpath(folder).catch(() => undefined));
  const target = base && (await realpath(join(base, path)).catch(() => undefined));
  if (!base || !target)
    throw new LinkingError("Item not found. Check that OneDrive uses the same folder name on this Mac.");
  if (!inside(base, target)) throw new LinkingError("This link points outside its OneDrive folder.");

  // Never launch an application, script, or shortcut supplied by a link.
  try {
    const info = await stat(target);
    const document =
      /\.(?:xlsx?|xlsm|xlsb|docx?|docm|pptx?|pptm|pdf|txt|md|rtf|csv|pages|numbers|key|png|jpe?g|heic)$/i;
    if (info.isFile() && document.test(target)) await open(target);
    else await showInFinder(target);
  } catch {
    throw new LinkingError("Clipmark could not open this OneDrive item. Check that it is available on this Mac.");
  }
}
