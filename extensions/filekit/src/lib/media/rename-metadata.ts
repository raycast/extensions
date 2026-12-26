import type { MetaToken } from "../rename/plan";
import { mapLimit } from "../scan/limit";
import { imageMetadata, type ImageMeta, isAudio, isVideo, mediaInfo, type MediaInfo } from "./kit";
import { compactDuration } from "./math";
import { IMAGE_EXTENSIONS } from "../apps/catalog";
import { extensionOf } from "../filesystem/names";
import { basename } from "node:path";

type Tokens = Partial<Record<MetaToken, string>>;

/** EXIF "2024:05:01 12:30:00" → "2024-05-01". */
export function exifDate(value: string | undefined): string | undefined {
  const m = /^(\d{4})[:-](\d{2})[:-](\d{2})/.exec(value ?? "");
  return m ? `${m[1]}-${m[2]}-${m[3]}` : undefined;
}

const clean = (v: string | undefined) => v?.replace(/[/:]/g, "-").trim() || undefined;

export function tokensFromImage(meta: ImageMeta): Tokens {
  return {
    taken: exifDate(meta.taken),
    width: meta.width ? String(meta.width) : undefined,
    height: meta.height ? String(meta.height) : undefined,
    camera: clean(meta.model),
  };
}

export function tokensFromMedia(info: MediaInfo): Tokens {
  const video = info.tracks.find((t) => t.type === "video");
  const date = info.metadata.creationDate ?? info.metadata.creationdate;
  return {
    taken: exifDate(date),
    width: video ? String(video.width) : undefined,
    height: video ? String(video.height) : undefined,
    artist: clean(info.metadata.artist ?? info.metadata.author),
    album: clean(info.metadata.albumName),
    title: clean(info.metadata.title),
    duration: info.duration > 0 ? compactDuration(info.duration) : undefined,
  };
}

/** Metadata token values for each path that has any, read with ImageIO and AVFoundation (not Spotlight). */
export async function readRenameMetadata(paths: string[]): Promise<Map<string, Tokens>> {
  const out = new Map<string, Tokens>();
  const images = paths.filter((p) => IMAGE_EXTENSIONS.has(extensionOf(basename(p))));
  if (images.length > 0) {
    for (const meta of await imageMetadata(images).catch(() => [] as ImageMeta[])) {
      if (!meta.error) out.set(meta.path, tokensFromImage(meta));
    }
  }
  const media = paths.filter((p) => isAudio(p) || isVideo(p));
  await mapLimit(media, 4, async (p) => {
    const info = await mediaInfo(p).catch(() => undefined);
    if (info) out.set(p, tokensFromMedia(info));
  });
  return out;
}
