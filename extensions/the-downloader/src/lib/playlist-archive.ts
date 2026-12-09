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

/** `… (id).mp4`, as `playlistTemplateIn` names a playlist's files. */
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

function listNames(folder: string): string[] {
  try {
    return fs.readdirSync(folder);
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
export function pruneArchive(archivePath: string, folder: string, kind: ArchiveKind): void {
  let text: string;
  try {
    text = fs.readFileSync(archivePath, "utf8");
  } catch {
    return;
  }
  const names = listNames(folder);
  for (const name of [...names]) {
    const inner = path.join(folder, name);
    try {
      if (fs.statSync(inner).isDirectory()) names.push(...listNames(inner));
    } catch {
      /* gone meanwhile */
    }
  }
  const present = idsOfFiles(names, kind);
  const lines = text.split("\n").filter(Boolean);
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
    known = new Set(fs.readFileSync(archivePath, "utf8").split("\n").filter(Boolean));
  } catch {
    /* no archive yet */
  }
  const added = [...ids].map((id) => `${extractor} ${id}`).filter((line) => !known.has(line));
  if (added.length === 0) return;
  fs.mkdirSync(path.dirname(archivePath), { recursive: true });
  fs.appendFileSync(archivePath, added.map((line) => `${line}\n`).join(""));
}
