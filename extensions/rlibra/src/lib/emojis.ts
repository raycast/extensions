import { Cache } from "@raycast/api";

import { type Emoji, getEmojis } from "./api";

const emojiCache = new Cache({ namespace: "twolibra-reader" });
const CACHE_KEY = "emoji-map-v1";
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

interface CachedEmojis {
  fetchedAt: number;
  emojis: Emoji[];
}

export async function loadEmojis(signal?: AbortSignal): Promise<Emoji[]> {
  const raw = emojiCache.get(CACHE_KEY);
  let cached: CachedEmojis | undefined;

  if (raw) {
    try {
      const parsed = JSON.parse(raw) as CachedEmojis;
      if (Array.isArray(parsed.emojis)) cached = parsed;
    } catch {
      // Ignore corrupt cache entries and fetch again.
    }
  }

  if (cached && Date.now() - cached.fetchedAt < MAX_AGE_MS) {
    return cached.emojis;
  }

  try {
    const emojis = await getEmojis(signal);
    emojiCache.set(
      CACHE_KEY,
      JSON.stringify({ fetchedAt: Date.now(), emojis } satisfies CachedEmojis),
    );
    return emojis;
  } catch (error) {
    if (cached) return cached.emojis;
    throw error;
  }
}
