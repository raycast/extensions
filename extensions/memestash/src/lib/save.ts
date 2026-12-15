/**
 * The Raycast half of Save Meme: read what the user copied and hand it to the
 * pure pipeline in store.ts.
 */
import { Clipboard, getPreferenceValues } from "@raycast/api";
import { runAppleScript } from "@raycast/utils";
import { readFile, rm } from "fs/promises";
import { tmpdir } from "os";
import { basename, join } from "path";
import { ensureLibraryDir, getThumbnailDir } from "./library";
import {
  download,
  findPostMedia,
  fullGiphyUrl,
  fullXImageUrl,
  isPostUrl,
  pickSource,
  saveMeme,
  SaveResult,
  Source,
} from "./store";

// macOS keeps a copied bitmap (for example from Preview or a screenshot) only
// as raw data. The Raycast clipboard API cannot return it, so AppleScript
// writes it to a PNG file.
async function readRawClipboardImage(): Promise<Buffer | undefined> {
  const target = join(tmpdir(), `memestash-${Date.now()}.png`);
  try {
    await runAppleScript(
      `on run argv
  set f to open for access POSIX file (item 1 of argv) with write permission
  try
    write (the clipboard as «class PNGf») to f
  end try
  close access f
end run`,
      [target],
    );
    const data = await readFile(target);
    return data.length > 0 ? data : undefined;
  } catch {
    return undefined;
  } finally {
    await rm(target, { force: true });
  }
}

/**
 * Set `capture` to read a raw image now. Clipboard history needs this, because
 * the clipboard can change before the user picks an entry.
 */
export async function readClipboardSource(
  offset = 0,
  capture = false,
): Promise<Source> {
  const content = await Clipboard.read({ offset });
  return withRawImage(pickSource(content), offset, capture);
}

async function withRawImage(
  source: Source,
  offset: number,
  capture: boolean,
): Promise<Source> {
  if (source.kind === "url" && source.fallback) {
    const fallback = await withRawImage(source.fallback, offset, capture);
    return {
      ...source,
      fallback: fallback.kind === "none" ? undefined : fallback,
    };
  }
  if (source.kind !== "raw-image") return source;
  // Older history entries are not on the system clipboard, so only offset 0
  // can use raw data.
  if (offset > 0) return { kind: "none" };
  if (!capture) return source;
  const data = await readRawClipboardImage();
  return data ? { kind: "raw-image", data } : { kind: "none" };
}

function save(data: Buffer, fileName?: string): Promise<SaveResult> {
  return saveMeme({
    folder: ensureLibraryDir(),
    thumbnails: getThumbnailDir(),
    data,
    fileName,
  });
}

export async function saveSource(source: Source): Promise<SaveResult> {
  switch (source.kind) {
    case "url": {
      try {
        const url = isPostUrl(source.url)
          ? await findPostMedia(
              source.url,
              getPreferenceValues<Preferences>().xBearerToken,
            )
          : fullXImageUrl(fullGiphyUrl(source.url));
        const { data, name } = await download(url);
        return await save(data, name);
      } catch (error) {
        // Some images need browser cookies or are copied offline. Their pixels
        // are still on the clipboard.
        if (!source.fallback) throw error;
        return saveSource(source.fallback).catch(() => Promise.reject(error));
      }
    }
    case "file":
      return save(await readFile(source.path), basename(source.path));
    case "raw-image": {
      const data = source.data ?? (await readRawClipboardImage());
      if (!data) throw new Error("Copy an image, a GIF, or an image URL first");
      return save(data);
    }
    case "none":
      throw new Error("Copy an image, a GIF, or an image URL first");
  }
}
