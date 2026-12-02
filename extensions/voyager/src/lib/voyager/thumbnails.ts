import { useEffect, useState } from "react";
import { renderGridImage, renderThumbnail, type ThumbnailOptions } from "./preview.ts";

type ItemImageOptions = ThumbnailOptions & { iconOnly?: boolean };

export const THUMBNAIL_PIXELS = { list: 40, preview: 512 } as const;

export function gridThumbnailPixels(columns: number): number {
  if (columns <= 4) return 512;
  return columns <= 6 ? 384 : 256;
}

const MAX_CONCURRENT = 2;
const inflight = new Map<string, Promise<string | null>>();
const queue: (() => void)[] = [];
let active = 0;

export async function getThumbnail(
  path: string,
  maxPixel: number,
  { compact = false, iconOnly = false }: ItemImageOptions = {},
): Promise<string | null> {
  const key = JSON.stringify([path, maxPixel, compact, iconOnly]);
  const running = inflight.get(key);
  if (running) return running;

  const task = (async () => {
    if (active < MAX_CONCURRENT) {
      active += 1;
    } else {
      await new Promise<void>((resolve) => queue.push(resolve));
    }
    try {
      return compact ? await renderGridImage(path, maxPixel, iconOnly) : await renderThumbnail(path, maxPixel);
    } finally {
      const next = queue.shift();
      if (next) next();
      else active -= 1;
    }
  })();
  inflight.set(key, task);
  try {
    return await task;
  } finally {
    inflight.delete(key);
  }
}

export function useItemThumbnail(
  path: string | undefined,
  maxPixel: number,
  { compact = false, iconOnly = false }: ItemImageOptions = {},
): string | undefined {
  const [thumbnail, setThumbnail] = useState<{
    path: string;
    maxPixel: number;
    compact: boolean;
    iconOnly: boolean;
    data: string;
  }>();
  useEffect(() => {
    if (!path) return;
    let cancelled = false;
    getThumbnail(path, maxPixel, { compact, iconOnly }).then((data) => {
      if (!cancelled) setThumbnail(data ? { path, maxPixel, compact, iconOnly, data } : undefined);
    });
    return () => {
      cancelled = true;
    };
  }, [path, maxPixel, compact, iconOnly]);
  return thumbnail?.path === path &&
    thumbnail?.maxPixel === maxPixel &&
    thumbnail.compact === compact &&
    thumbnail.iconOnly === iconOnly
    ? thumbnail.data
    : undefined;
}
