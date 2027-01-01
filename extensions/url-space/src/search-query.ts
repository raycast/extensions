// Ported from website/src/searchQuery.ts — keep the syntax in sync.

const IS_PREFIX = "is:";
const TAG_PREFIX = "#";
const COLLECTION_PREFIX = "collection:";
const IS_FILTERS = ["favourite", "for-later"] as const;
type IsFilter = (typeof IS_FILTERS)[number];
export type SearchItem = { id: string; name: string };

// A word, or a collection token whose quoted name can contain spaces. An
// unclosed quote runs to the end of the text, so it can still be typed.
const WORD = /collection:"(?:[^"\\]|\\.)*(?:"(?=\s|$)|$)|\S+/gi;

function escapeName(name: string) {
  return name.replace(/[\\"]/g, "\\$&");
}

function isToken(filter: IsFilter) {
  return `${IS_PREFIX}${filter}`;
}

export function tagToken({ name }: Pick<SearchItem, "name">) {
  return `${TAG_PREFIX}${name}`;
}

export function collectionToken({ name }: Pick<SearchItem, "name">) {
  return `${COLLECTION_PREFIX}"${escapeName(name)}"`;
}

// Accepts the American spelling of favourite.
function normalizeWord(word: string) {
  return word.toLowerCase().replace(/^is:favor/, "is:favour");
}

export function parseSearchQuery(
  raw: string,
  tags: SearchItem[],
  collections: SearchItem[],
) {
  const words = [...raw.matchAll(WORD)];
  const filters = new Set<IsFilter>();
  const tagIds = new Set<string>();
  const text: string[] = [];

  const collectionIds = new Map(
    collections.map((c) => [collectionToken(c).toLowerCase(), c.id]),
  );
  const lastCollection = words
    .filter((m) => collectionIds.has(m[0].toLowerCase()))
    .at(-1);

  words.forEach((match) => {
    const word = match[0];
    const lower = normalizeWord(word);
    const filter = IS_FILTERS.find((f) => isToken(f) === lower);
    const tag = tags.find((t) => tagToken(t).toLowerCase() === lower);
    if (filter || tag || match === lastCollection) {
      if (filter) filters.add(filter);
      if (tag) tagIds.add(tag.id);
      return;
    }
    text.push(word);
  });

  return {
    text: text.join(" "),
    favourite: filters.has("favourite") || undefined,
    forLater: filters.has("for-later") || undefined,
    tagIds: tagIds.size > 0 ? [...tagIds] : undefined,
    collectionId:
      lastCollection && collectionIds.get(lastCollection[0].toLowerCase()),
  };
}

// Appends a token unless the query already contains it. Only one collection
// can apply, so adding one replaces any other.
export function addToken(raw: string, token: string) {
  const words = [...raw.matchAll(WORD)]
    .map((m) => m[0])
    .filter(
      (word) =>
        !token.startsWith(COLLECTION_PREFIX) ||
        !word.toLowerCase().startsWith(`${COLLECTION_PREFIX}"`),
    );
  if (words.some((word) => normalizeWord(word) === normalizeWord(token))) {
    return raw;
  }
  return `${[...words, token].join(" ")} `;
}
