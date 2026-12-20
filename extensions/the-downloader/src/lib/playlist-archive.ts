import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/**
 * yt-dlp's download archive for a playlist (`--download-archive`): one line
 * per finished video, `<extractor> <id>`. With it, downloading the playlist
 * again skips its saved videos without asking the site about each of them —
 * so a stopped or blocked run picks up where it ended, quickly and without
 * hundreds of requests. The archive only ever says what is in the folder:
 * `pruneArchive` drops videos whose file is gone, so they download again.
 */

export type ArchiveKind = "video" | "audio";

const EXTENSIONS: Record<ArchiveKind, string[]> = {
  video: ["mp4", "mkv", "webm", "mov"],
  audio: ["mp3", "m4a", "opus", "flac", "wav", "ogg", "aac"],
};

/**
 * `… (id).mp4`, as `playlistTemplateIn` names a playlist's files whatever the Video: File Name template
 * (`playlistName`): the id in brackets right before the extension is the only place an id is read from, so another
 * file that merely has the id somewhere in its name never keeps a deleted video's entry.
 */
function idsOfFiles(names: string[], kind: ArchiveKind): Set<string> {
  const ext = EXTENSIONS[kind].join("|");
  const re = new RegExp(`\\(([^()]+)\\)\\.(?:${ext})$`, "i");
  const ids = new Set<string>();
  for (const name of names) {
    const match = re.exec(name);
    if (match) ids.add(match[1]);
  }
  return ids;
}

/** The archive's entries. On Windows yt-dlp ends its lines with `\r\n`. */
function archiveLines(text: string): string[] {
  return text.split(/\r?\n/).filter(Boolean);
}

function listNames(folder: string, includeChildren = false): string[] {
  try {
    return fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
      if (entry.isFile()) return [entry.name];
      return includeChildren && entry.isDirectory() ? listNames(path.join(folder, entry.name)) : [];
    });
  } catch {
    return [];
  }
}

/** The archive for one playlist link and kind (video or audio), in the extension's own folder. */
export function playlistArchivePath(supportPath: string, url: string, kind: ArchiveKind): string {
  const key = createHash("sha1").update(`${kind}\n${url}`).digest("hex").slice(0, 16);
  return path.join(supportPath, "playlist-archives", `${key}.txt`);
}

/**
 * Keep only the archive's videos that are still saved, as `kind`, in `folder`
 * or a folder directly inside it (where a playlist's own folder is).
 */
export function pruneArchive(archivePath: string, folder: string, kind: ArchiveKind, listFolder?: string): void {
  let text: string;
  try {
    text = fs.readFileSync(archivePath, "utf8");
  } catch {
    return;
  }
  const names = listFolder ? [...listNames(folder), ...listNames(listFolder)] : listNames(folder, true);
  const present = idsOfFiles(names, kind);
  const lines = archiveLines(text);
  const kept = lines.filter((line) => present.has(line.slice(line.indexOf(" ") + 1)));
  if (kept.length !== lines.length) fs.writeFileSync(archivePath, kept.map((line) => `${line}\n`).join(""));
}

/**
 * Add the videos already saved in `listFolder` (the playlist's own folder,
 * from a run before the archive existed) under `extractor`, yt-dlp's
 * lower-case name for the site (`youtube`).
 */
export function seedArchive(archivePath: string, listFolder: string, kind: ArchiveKind, extractor: string): void {
  const ids = idsOfFiles(listNames(listFolder), kind);
  if (ids.size === 0) return;
  let known = new Set<string>();
  try {
    known = new Set(archiveLines(fs.readFileSync(archivePath, "utf8")));
  } catch {
    /* no archive yet */
  }
  const added = [...ids].map((id) => `${extractor} ${id}`).filter((line) => !known.has(line));
  if (added.length === 0) return;
  fs.mkdirSync(path.dirname(archivePath), { recursive: true });
  fs.appendFileSync(archivePath, added.map((line) => `${line}\n`).join(""));
}

/**
 * The playlist's own folder inside `folder`, when `title` can be the name of
 * one that is there. yt-dlp names the folder after the playlist and cleans the
 * title for the file system first, so a title with a path separator in it
 * (`A/B`, `../Other`) is some other folder, or none: never looked into.
 */
export function playlistFolderIn(folder: string, title: string): string | undefined {
  if (!title || /[\\/]/.test(title) || title === "." || title === "..") return undefined;
  const inner = path.join(folder, title);
  try {
    return fs.lstatSync(inner).isDirectory() ? inner : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Get a playlist's archive ready for a download into `folder` and return its
 * path, or `undefined` when it can't be used: yt-dlp then still skips the
 * files that are there, only slower. yt-dlp doesn't make the archive's folder
 * and fails after its first video without it, so it is made here. `listTitle`
 * names the playlist's own folder, to take in videos saved before the archive
 * existed (`extractor` is yt-dlp's lower-case name for the site).
 */
export function preparePlaylistArchive(o: {
  supportPath: string;
  url: string;
  kind: ArchiveKind;
  folder: string;
  seed?: { listTitle: string; extractor: string };
}): string | undefined {
  const archive = playlistArchivePath(o.supportPath, o.url, o.kind);
  try {
    fs.mkdirSync(path.dirname(archive), { recursive: true });
    const listFolder = o.seed ? playlistFolderIn(o.folder, o.seed.listTitle) : undefined;
    pruneArchive(archive, o.folder, o.kind, listFolder);
    if (o.seed && listFolder) seedArchive(archive, listFolder, o.kind, o.seed.extractor);
    return archive;
  } catch {
    return undefined;
  }
}
