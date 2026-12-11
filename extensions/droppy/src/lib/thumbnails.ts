import { useCachedPromise } from "@raycast/utils";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { supportFolder } from "./images";

/** Kinds whose Finder icon says less than the file itself: a video's frame, a PDF's first page. */
const PREVIEWABLE = new Set(["video", "pdf", "document"]);
const KEEP_THUMBNAILS = 300;

function quickLookThumbnail(file: string, folder: string): Promise<string | undefined> {
  return new Promise((resolve) => {
    execFile("/usr/bin/qlmanage", ["-t", "-s", "512", "-o", folder, file], { timeout: 15_000 }, () => {
      const out = path.join(folder, `${path.basename(file)}.png`);
      resolve(existsSync(out) ? out : undefined);
    });
  });
}

/** A Quick Look thumbnail, made once per version of the file and kept in the extension's support folder. */
async function thumbnailFor(file: string): Promise<string | undefined> {
  let stamp: string;
  try {
    const info = statSync(file);
    stamp = `${file}|${info.mtimeMs}|${info.size}`;
  } catch {
    return undefined;
  }
  const key = createHash("sha1").update(stamp).digest("hex").slice(0, 16);
  const folder = supportFolder(path.join("thumbnails", key));
  const out = path.join(folder, `${path.basename(file)}.png`);
  return existsSync(out) ? out : quickLookThumbnail(file, folder);
}

function pruneThumbnails() {
  const root = supportFolder("thumbnails");
  const folders = readdirSync(root)
    .map((name) => {
      const full = path.join(root, name);
      try {
        return { full, at: statSync(full).mtimeMs };
      } catch {
        return undefined;
      }
    })
    .filter((item): item is { full: string; at: number } => !!item)
    .sort((a, b) => b.at - a.at);
  for (const stale of folders.slice(KEEP_THUMBNAILS)) rmSync(stale.full, { recursive: true, force: true });
}

async function loadThumbnails(joined: string): Promise<Record<string, string>> {
  const files = joined ? joined.split("\n") : [];
  const thumbnails: Record<string, string> = {};
  for (let start = 0; start < files.length; start += 4) {
    const batch = files.slice(start, start + 4);
    const made = await Promise.all(batch.map(thumbnailFor));
    batch.forEach((file, index) => {
      const thumbnail = made[index];
      if (thumbnail) thumbnails[file] = thumbnail;
    });
  }
  if (files.length > 0) pruneThumbnails();
  return thumbnails;
}

/** File path to its Quick Look thumbnail, for videos, PDFs and documents. */
export function useThumbnails(entries: { path?: string | null; kind: string }[]): Record<string, string> {
  const files = entries
    .filter((entry) => entry.path && PREVIEWABLE.has(entry.kind))
    .map((entry) => entry.path as string);
  const { data } = useCachedPromise(loadThumbnails, [[...new Set(files)].join("\n")], { keepPreviousData: true });
  return data ?? {};
}
