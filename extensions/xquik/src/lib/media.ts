import { createWriteStream } from "node:fs";
import { mkdir, rename, rm } from "node:fs/promises";
import { homedir } from "node:os";
import { extname, join } from "node:path";
import { pipeline } from "node:stream/promises";
import { fetchFile, request } from "./api";
import { mediaDownloadSchema, SavedMedia } from "./schemas";

const FALLBACK_EXTENSIONS: Record<string, string> = { photo: "jpg", video: "mp4", animated_gif: "mp4" };
const MEDIA_EXTENSION = /^(?:avif|gif|jpe?g|m4v|mov|mp4|png|webm|webp)$/i;

export function mediaFileName({ mediaUrl, mediaType, tweetId }: SavedMedia, index: number): string {
  const extension = extname(new URL(mediaUrl).pathname).slice(1);
  return `xquik-${tweetId}-${index}.${MEDIA_EXTENSION.test(extension) ? extension : FALLBACK_EXTENSIONS[mediaType]}`;
}

async function saveFile(url: string, path: string): Promise<void> {
  const partial = `${path}.part`;
  try {
    await pipeline(await fetchFile(url), createWriteStream(partial));
    await rename(partial, path);
  } catch (error) {
    await rm(partial, { force: true });
    throw error;
  }
}

export async function saveMedia(post: string, folder = join(homedir(), "Downloads")): Promise<string[]> {
  const { items } = await request(mediaDownloadSchema, "/x/media/download", {
    method: "POST",
    body: { tweetInput: post },
  });
  await mkdir(folder, { recursive: true });
  return Promise.all(
    items.map(async (item, index) => {
      const path = join(folder, mediaFileName(item, index));
      await saveFile(item.mediaUrl, path);
      return path;
    }),
  );
}
