// What Free Disk's pictures read: what each offered file takes now (Mint's own record of it, else the file itself), and
// what Mint's AI conversations look found. Mint is never asked and nothing is written.

import { lstat, stat, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { parseConversations, parseSizesNow } from "./free-disk-figures";
import { isCompression } from "./mint-panes";
import type { Copy } from "./mint-panes";

/** A larger record than this is another Mint's: left unread rather than filling Raycast's memory. */
const MOST_BYTES = 64 * 1024 * 1024;
const support = () => join(homedir(), "Library", "Application Support", "Mint");

async function readJSON(path: string): Promise<unknown> {
  try {
    if ((await stat(path)).size > MOST_BYTES) return undefined;
    return JSON.parse(await readFile(path, "utf8"));
  } catch {
    // Not there, or being written: the next look reads it again.
    return undefined;
  }
}

/** Files asked for their size at once. */
const AT_ONCE = 200;

/**
 * Adds what Mint's record does not know: a look from Raycast leaves that record as it was, so after Scan Again here the
 * pictures had no "now" beside "optimized" (the Store captures of 2027-01-01). A file's blocks are what it takes.
 */
export async function addSizes(sizes: Map<string, number>, items: Copy[]): Promise<Map<string, number>> {
  const least = new Map<string, number>();
  for (const item of items) {
    const path = isCompression(item) ? item.path : (item.keeper ?? item.path);
    const saving = isCompression(item) ? item.estimatedSavingBytes : 1;
    if ((sizes.get(path) ?? 0) < saving) least.set(path, saving);
  }
  const missing = [...least];
  for (let from = 0; from < missing.length; from += AT_ONCE)
    await Promise.all(
      missing.slice(from, from + AT_ONCE).map(async ([path, saving]) => {
        // Gone, or not to be read: the picture then says only what can come back.
        const bytes = await lstat(path).then(
          (file) => file.blocks * 512,
          () => 0,
        );
        if (bytes >= saving) sizes.set(path, bytes);
      }),
    );
  return sizes;
}

/** `items`: the look's own files, as Mint answered it. */
export async function readDiskSizes(
  items: Copy[] = [],
  folder = support(),
): Promise<{ now: Map<string, number>; conversations?: number }> {
  const [offered, conversations] = await Promise.all([
    readJSON(join(folder, "clone-dedupe-scan.json")),
    readJSON(join(folder, "ai-archive-offload-summary.json")),
  ]);
  return {
    now: await addSizes(parseSizesNow(offered), items),
    conversations: parseConversations(conversations, Date.now()),
  };
}
