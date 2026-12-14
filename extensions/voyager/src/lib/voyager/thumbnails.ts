import { useEffect, useState } from "react";
import { renderGridImage, renderThumbnail, type ThumbnailOptions } from "./preview.ts";

type ItemImageOptions = ThumbnailOptions & { iconOnly?: boolean };

export const THUMBNAIL_PIXELS = { list: 40, preview: 512 } as const;

export function gridThumbnailPixels(columns: number): number {
  if (columns <= 4) return 512;
  return columns <= 6 ? 384 : 256;
}

const MAX_CONCURRENT = 2;

type ThumbnailTask = { waiters: number; result: Promise<string | null> };
type ThumbnailRenderer = (
  path: string,
  maxPixel: number,
  options: Required<ItemImageOptions>,
) => Promise<string | null>;

export function createThumbnailLoader(render: ThumbnailRenderer) {
  const inflight = new Map<string, ThumbnailTask>();
  const queue: (() => void)[] = [];
  let active = 0;

  async function acquireSlot() {
    if (active < MAX_CONCURRENT) active += 1;
    else await new Promise<void>((resolve) => queue.push(resolve));
  }

  function enqueue(key: string, renderItem: () => Promise<string | null>): ThumbnailTask {
    const task: ThumbnailTask = {
      waiters: 0,
      result: acquireSlot()
        .then(() => (task.waiters > 0 ? renderItem() : null))
        .catch(() => null)
        .finally(() => {
          inflight.delete(key);
          const next = queue.shift();
          if (next) next();
          else active -= 1;
        }),
    };
    inflight.set(key, task);
    return task;
  }

  return async (
    path: string,
    maxPixel: number,
    { compact = false, iconOnly = false, signal }: ItemImageOptions & { signal?: AbortSignal } = {},
  ): Promise<string | null> => {
    if (signal?.aborted) return null;
    const key = JSON.stringify([path, maxPixel, compact, iconOnly]);
    const task = inflight.get(key) ?? enqueue(key, () => render(path, maxPixel, { compact, iconOnly }));
    task.waiters += 1;
    const release = () => {
      task.waiters -= 1;
    };
    signal?.addEventListener("abort", release, { once: true });
    try {
      const result = await task.result;
      return signal?.aborted ? null : result;
    } finally {
      signal?.removeEventListener("abort", release);
      if (!signal?.aborted) release();
    }
  };
}

export const getThumbnail = createThumbnailLoader((path, maxPixel, { compact, iconOnly }) =>
  compact ? renderGridImage(path, maxPixel, iconOnly) : renderThumbnail(path, maxPixel),
);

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
    const controller = new AbortController();
    void getThumbnail(path, maxPixel, { compact, iconOnly, signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) setThumbnail(data ? { path, maxPixel, compact, iconOnly, data } : undefined);
    });
    return () => controller.abort();
  }, [path, maxPixel, compact, iconOnly]);
  return thumbnail?.path === path &&
    thumbnail?.maxPixel === maxPixel &&
    thumbnail.compact === compact &&
    thumbnail.iconOnly === iconOnly
    ? thumbnail.data
    : undefined;
}
