import { Cache } from "@raycast/api";
import { existsSync } from "fs";
import { recognizeText } from "swift:../swift";

import { withRenderedImage } from "./api/export";
import { fullSizePath, largePreviewPath, withEditsNow } from "./api/library";
import { type Asset, ignore, readsText } from "./api/model";
import { tidyText } from "./api/text";

/** The text read in each photo, by item and edit: Live Text takes a fraction of a second a picture. */
const cache = new Cache({ namespace: "live-text" });

/** How the cached text was read: a new way of reading reads every picture again (1: Vision's lines). */
const READING = 2;

/** What a read that runs long says: the text models load at the first, which can take a minute. */
export const FIRST_READ = "the first time on this Mac can take up to a minute";

/** What a read that failed says, before why. */
export const TEXT_FAILURE = "The text couldn't be read";

/**
 * The picture to read and its cache key. The full-size picture the library holds, so a screenshot's
 * small print reads right; else Photos' larger preview, when iCloud keeps the original (its small
 * thumbnail is too small for text); no path when only an export from Photos has it. The key names
 * the reading, the edit and the picture read: a new edit, or the original downloaded, reads it again.
 */
function pictureOf(asset: Asset): { path?: string; key: string } {
  const full = fullSizePath(asset);
  const preview = largePreviewPath(asset.uuid);
  const [path, source] = full ? [full, "full"] : existsSync(preview) ? [preview, "preview"] : [undefined, "export"];
  // `edited` too: an edit reverted in Photos can keep its time, and the original is a different picture.
  return { path, key: `${READING} ${asset.uuid} ${asset.edited} ${asset.editedAt ?? "original"} ${source}` };
}

/** The text in the picture at `path` as Live Text lays it out, its blocks in reading order; empty when it has none. */
export const textInPicture = async (path: string) => tidyText(await recognizeText(path));

/** The latest recognition asked for: one at a time, each waiting for those asked before. */
let queue: Promise<unknown> = Promise.resolve();

/**
 * Runs `work` once the recognitions asked for earlier are done, or skips it when `signal` says it is
 * no longer wanted: moving through the List asks for every item passed, and only the one it
 * stops on is read.
 */
function inTurn<T>(work: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  const turn = queue.then(() => {
    signal?.throwIfAborted();
    return work();
  });
  queue = turn.catch(ignore);
  return turn;
}

/**
 * Pictures read as having no text, while the command is open. Never kept in the cache: Live Text's
 * service can answer "no text" for minutes while its models reload, and a picture cached so would
 * never be read again; the next launch reads it once more.
 */
const noText = new Set<string>();

const cached = (key: string) => (noText.has(key) ? "" : cache.get(key));

/**
 * The text in a photo, read on the Mac with Live Text and cached: from the picture the library holds,
 * or, with `exporting`, from an export when it holds none (Photos opens in the background; the export
 * waits outside the queue, so the List's reads don't wait for it), and with the edits as they are now.
 * Empty when the photo has no text; undefined for a video, or with nothing to read and `exporting` off.
 */
export async function assetText(
  item: Asset,
  { exporting = false, signal }: { exporting?: boolean; signal?: AbortSignal } = {},
): Promise<string | undefined> {
  if (!readsText(item)) return undefined;
  // Copy Text and Ray read the edits as they are now; a pane, the item as the list loaded it.
  const asset = exporting ? await withEditsNow(item) : item;
  const { path, key } = pictureOf(asset);
  const known = cached(key);
  if (known !== undefined) return known;
  if (!path && !exporting) return undefined;
  const read = (file: string) =>
    inTurn(async () => {
      // Read meanwhile, by a turn asked for before this one.
      const meanwhile = cached(key);
      if (meanwhile !== undefined) return meanwhile;
      const text = await textInPicture(file);
      if (text) cache.set(key, text);
      else noText.add(key);
      return text;
    }, signal);
  return path ? read(path) : withRenderedImage(asset, read, signal);
}
