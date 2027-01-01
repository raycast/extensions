import { useEffect, useRef, useState } from "react";
import type { Cover } from "./picture";
import { imageUrl } from "./roon";
import { store } from "./store";

const RETRY = 5000;
// The largest one is 212 points wide, and a sharp screen has two pixels for each. One size for all screens, so that a cover
// stays when the next one opens. Now Playing hands it to Raycast every second, so it is no larger.
const SIZE = 440;
// Far more than a cover of this size takes.
const MOST_BYTES = 2_000_000;

// An SVG loads nothing from an address, so the picture has to hold the cover itself. It only comes from the Roon Server that
// was connected last. Gives null when Roon has none, and nothing when it could not be loaded.
export async function loadCover(key: string): Promise<Cover | undefined> {
  try {
    const { address } = await store.load();
    if (!address) return undefined;
    const url = new URL(imageUrl(address, key, SIZE));
    // A key such as ".." would lead out of the images.
    if (!url.pathname.startsWith("/api/image/")) return null;
    const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(5000) });
    if (response.status === 404) return null;
    if (!response.ok || !response.body) return undefined;
    const type = response.headers.get("content-type")?.split(";")[0] ?? "image/jpeg";
    if (!/^image\/[\w.+-]+$/.test(type)) return null;
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      // Leaving the loop ends the download.
      if (size > MOST_BYTES) return null;
      chunks.push(chunk);
    }
    return `data:${type};base64,${Buffer.concat(chunks).toString("base64")}`;
  } catch {
    return undefined;
  }
}

/** Loads covers by Roon's keys for them. One without a key has no cover. */
export function useCovers(keys: (string | undefined)[]): Cover[] | undefined[] {
  const [covers, setCovers] = useState<Record<string, Cover>>({});
  const failed = useRef(new Set<string>());
  useEffect(() => {
    let isStale = false;
    const timers: NodeJS.Timeout[] = [];
    const load = async (key: string) => {
      const cover = await loadCover(key);
      if (isStale) return;
      if (cover === undefined) {
        failed.current.add(key);
        timers.push(setTimeout(() => load(key), RETRY));
      } else {
        failed.current.delete(key);
      }
      // Until it works, it looks like one without a cover.
      setCovers((before) => (before[key] === (cover ?? null) ? before : { ...before, [key]: cover ?? null }));
    };
    for (const key of new Set(keys)) {
      if (key && (covers[key] === undefined || failed.current.has(key))) load(key);
    }
    return () => {
      isStale = true;
      timers.forEach(clearTimeout);
    };
  }, [keys.join()]);
  return keys.map((key) => (key ? covers[key] : null)) as Cover[];
}
