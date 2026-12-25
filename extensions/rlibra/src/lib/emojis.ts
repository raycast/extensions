import { Cache } from "@raycast/api";

import { type Emoji, getEmojis } from "./api";

const emojiCache = new Cache({ namespace: "twolibra-reader" });
const CACHE_KEY = "emoji-map-v1";
const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const EMOJI_SHORTCODE_PATTERN =
  /:((?=[A-Za-z0-9_-]*(?:[A-Za-z]|[0-9]{3}))[A-Za-z0-9_-]+(?:[ \t]+[A-Za-z0-9_-]+){0,3}):/g;

export type EmojiLookup = ReadonlyMap<string, Emoji>;

export const EMPTY_EMOJI_LOOKUP: EmojiLookup = new Map();

interface CachedEmojis {
  fetchedAt: number;
  emojis: Emoji[];
}

function normalizeEmojiKey(value: string): string {
  return value
    .replace(/^:|:$/g, "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
}

export function createEmojiLookup(emojis: Emoji[]): EmojiLookup {
  const lookup = new Map<string, Emoji>();
  for (const emoji of emojis) {
    const key = normalizeEmojiKey(emoji.code);
    if (key) lookup.set(key, emoji);
  }
  return lookup;
}

export function replaceEmojiShortcodes(
  text: string,
  lookup: EmojiLookup,
  replacer?: (
    emoji: Emoji | undefined,
    shortcode: string,
    match: string,
  ) => string,
): string {
  if (!text) return text;
  return text.replace(EMOJI_SHORTCODE_PATTERN, (match, shortcode: string) => {
    const emoji = lookup.get(normalizeEmojiKey(shortcode));
    if (replacer) return replacer(emoji, shortcode, match);
    return `[${shortcode.replace(/_/g, " ")}]`;
  });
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
