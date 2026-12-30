import { useEffect, useRef, useState } from "react";
import type { Cover } from "./picture";

const RETRY = 5000;

// An SVG loads nothing from an address, so the picture has to hold the cover itself. Gives null when Roon has none, and
// nothing when it could not be loaded.
export async function loadCover(url: string): Promise<Cover | undefined> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (response.status === 404) return null;
    if (!response.ok) return undefined;
    const type = response.headers.get("content-type")?.split(";")[0] ?? "image/jpeg";
    return `data:${type};base64,${Buffer.from(await response.arrayBuffer()).toString("base64")}`;
  } catch {
    return undefined;
  }
}

/** Loads covers by their addresses. One without an address has no cover. */
export function useCovers(urls: (string | undefined)[]): Cover[] | undefined[] {
  const [covers, setCovers] = useState<Record<string, Cover>>({});
  const failed = useRef(new Set<string>());
  useEffect(() => {
    let isStale = false;
    const timers: NodeJS.Timeout[] = [];
    const load = async (url: string) => {
      const cover = await loadCover(url);
      if (isStale) return;
      if (cover === undefined) {
        failed.current.add(url);
        timers.push(setTimeout(() => load(url), RETRY));
      } else {
        failed.current.delete(url);
      }
      // Until it works, it looks like one without a cover.
      setCovers((before) => (before[url] === (cover ?? null) ? before : { ...before, [url]: cover ?? null }));
    };
    for (const url of new Set(urls)) {
      if (url && (covers[url] === undefined || failed.current.has(url))) load(url);
    }
    return () => {
      isStale = true;
      timers.forEach(clearTimeout);
    };
  }, [urls.join()]);
  return urls.map((url) => (url ? covers[url] : null)) as Cover[];
}
