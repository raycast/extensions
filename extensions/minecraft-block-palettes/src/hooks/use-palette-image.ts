import { useEffect, useRef, useState } from "react";
import { composePaletteImage, getCachedPaletteImage, getPaletteImageKey } from "../utils/palette-image";

/**
 * Composes the 3x2 palette images for a list of palettes' block tuples and returns a map of
 * palette image key -> local PNG path. Images that are already cached on disk are available right away;
 * missing ones are composed in the background and fill in as they finish.
 */
export function usePaletteImages(paletteBlocks: readonly (readonly string[])[]): Record<string, string> {
  const [images, setImages] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const blocks of paletteBlocks) {
      const cached = getCachedPaletteImage(blocks);
      if (cached) {
        initial[getPaletteImageKey(blocks)] = cached;
      }
    }
    return initial;
  });

  const pendingRef = useRef<Set<string>>(new Set());
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const ready: Record<string, string> = {};
    const toCompose: { key: string; blocks: readonly string[] }[] = [];

    for (const blocks of paletteBlocks) {
      if (blocks.length !== 6) {
        continue;
      }
      const key = getPaletteImageKey(blocks);
      if (pendingRef.current.has(key)) {
        continue;
      }
      const cached = getCachedPaletteImage(blocks);
      if (cached) {
        ready[key] = cached;
      } else {
        pendingRef.current.add(key);
        toCompose.push({ key, blocks });
      }
    }

    if (Object.keys(ready).length > 0) {
      setImages((previous) => {
        const hasChanges = Object.entries(ready).some(([key, filePath]) => previous[key] !== filePath);
        return hasChanges ? { ...previous, ...ready } : previous;
      });
    }

    for (const { key, blocks } of toCompose) {
      composePaletteImage(blocks)
        .then((filePath) => {
          pendingRef.current.delete(key);
          if (!mountedRef.current) {
            return;
          }
          // Images are keyed by their block combination, so a result for a palette that is no longer
          // visible is harmless to keep (and saves work if it scrolls back into view).
          setImages((previous) => (previous[key] === filePath ? previous : { ...previous, [key]: filePath }));
        })
        .catch((error: unknown) => {
          pendingRef.current.delete(key);
          console.error("Failed to compose palette image", error);
        });
    }
  }, [paletteBlocks]);

  return images;
}

export type PaletteImageState = {
  imagePath: string | undefined;
  /** Set when composing failed, so callers can stop showing a loading state. */
  error: Error | null;
};

/** Composes (or reuses) the palette image for a single palette, e.g. for the detail view. */
export function usePaletteImage(blocks: readonly string[]): PaletteImageState {
  const [state, setState] = useState<PaletteImageState>(() => ({
    imagePath: getCachedPaletteImage(blocks),
    error: null,
  }));
  const key = getPaletteImageKey(blocks);
  const blocksRef = useRef(blocks);
  blocksRef.current = blocks;

  useEffect(() => {
    const currentBlocks = blocksRef.current;
    const cached = getCachedPaletteImage(currentBlocks);
    if (cached) {
      setState({ imagePath: cached, error: null });
      return;
    }

    setState({ imagePath: undefined, error: null });
    let cancelled = false;
    composePaletteImage(currentBlocks)
      .then((filePath) => {
        if (!cancelled) {
          setState({ imagePath: filePath, error: null });
        }
      })
      .catch((error: unknown) => {
        if (cancelled) {
          return;
        }
        console.error("Failed to compose palette image", error);
        setState({ imagePath: undefined, error: error instanceof Error ? error : new Error(String(error)) });
      });

    return () => {
      cancelled = true;
    };
  }, [key]);

  return state;
}
