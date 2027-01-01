import { useEffect, useRef, useState } from "react";
import { Item, itemIconUrl } from "./prices";
import { getPixelSprite } from "./sprites";

const CONCURRENT_DOWNLOADS = 4;

export type SpriteSource = { key: string; url: string };

export function usePixelSprites(sources: SpriteSource[]): Record<string, string | null> {
  const [sprites, setSprites] = useState<Record<string, string | null>>({});
  const loaded = useRef(new Set<string>());
  const keys = sources.map((source) => source.key).join(",");

  useEffect(() => {
    let cancelled = false;
    const queue = sources.filter((source) => !loaded.current.has(source.key));

    async function worker() {
      for (let source = queue.shift(); source && !cancelled; source = queue.shift()) {
        const url = await getPixelSprite(source.key, source.url);
        if (cancelled) return;
        loaded.current.add(source.key);
        setSprites((current) => ({ ...current, [source.key]: url }));
      }
    }

    Promise.all(Array.from({ length: CONCURRENT_DOWNLOADS }, worker));
    return () => {
      cancelled = true;
    };
    // Depends on `keys` rather than `sources`, which is a new array on every render.
  }, [keys]);

  return sprites;
}

export function useSprites(items: Item[]): Record<string, string | null> {
  return usePixelSprites(items.map((item) => ({ key: String(item.id), url: itemIconUrl(item) })));
}
