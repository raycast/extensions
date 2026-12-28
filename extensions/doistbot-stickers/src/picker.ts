import type { Sticker } from "./catalog";
import expressions from "./expressions.json" with { type: "json" };
import tags from "./tags.json" with { type: "json" };

export const mostUsed = "Frequently Used";
export const gridColumns = 7;
const mostUsedLimit = 2 * gridColumns;
export type Usage = Record<string, { count: number; lastUsed: number }>;

export function recordUse(usage: Usage, id: string, now = Date.now()): Usage {
  return { ...usage, [id]: { count: (usage[id]?.count ?? 0) + 1, lastUsed: now } };
}

const stickerTags: Record<string, string> = tags;
const expressionGroups = new Map(Object.entries(expressions).map(([tag, aliases]) => [tag, aliases.split(" ")]));
const expressionTerms = new Set([...expressionGroups].flatMap(([tag, aliases]) => [tag, ...aliases]));
const categoryTags: Record<string, string> = {
  Moods: "mood reactions emotions expressions",
  Festive: "holiday holidays festivities",
  "Hats & gear": "accessories",
  "Android team": "mobile google droid",
  "Apple team": "mobile ios macos mac",
  "Frontend team": "front-end web ui",
  "Backend team": "back-end api server",
  "Platform Team": "aws infrastructure devops",
  Todoister: "todoist doist",
  Cowboys: "cowboy western",
  Hobbit: "lotr lord of the rings tolkien",
  "Star Wars": "starwars",
  Warcraft: "world of warcraft",
};

function words(text: string) {
  const plain = text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  return plain.match(/[\p{L}\p{N}-]+/gu) ?? [];
}

export function keywords(sticker: Sticker) {
  const { id, name, category } = sticker;
  const terms = new Set(words([id, name, category, categoryTags[category]].join(" ")));
  // Only expand tagged expressions. "Mad scientist" is smiling.
  const searchTags = typeof sticker.tags === "string" ? sticker.tags : (stickerTags[id] ?? "");
  for (const tag of words(searchTags)) {
    terms.add(tag);
    for (const alias of expressionGroups.get(tag) ?? []) terms.add(alias);
  }
  if (terms.has("team")) terms.add("teams");
  if (terms.has("hat")) terms.add("hats");
  if (terms.has("shades")) terms.add("sunglasses");
  if (terms.has("sunglasses")) terms.add("shades");
  return [...terms];
}

function oneTypo(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length > b.length) return a.slice(i + 1) === b.slice(i);
  if (b.length > a.length) return b.slice(i + 1) === a.slice(i);
  if (a.slice(i + 1) === b.slice(i + 1)) return true;
  return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
}

// Only correct a word if no prefix matches and the correction is unambiguous.
function resolveTerm(term: string, stickers: { keywords: string[] }[]) {
  if (expressionTerms.has(term) || !/^[a-z]{5,}$/.test(term)) return term;
  let correction: string | undefined;
  for (const { keywords } of stickers) {
    for (const word of keywords) {
      if (word.startsWith(term)) return term;
      if (word === correction || !oneTypo(term, word)) continue;
      if (correction) return term;
      correction = word;
    }
  }
  return correction ?? term;
}

export function sectionsFor<T extends Sticker & { keywords: string[] }>(
  stickers: T[],
  usage: Usage,
  query: string,
  filter: string,
) {
  const terms = words(query).map((word) => resolveTerm(word, stickers));
  const name = terms.join(" ");
  const compound = terms.join("");

  function rank(a: Sticker, b: Sticker) {
    const left = usage[a.id];
    const right = usage[b.id];
    return (
      (right?.count ?? 0) - (left?.count ?? 0) ||
      (right?.lastUsed ?? 0) - (left?.lastUsed ?? 0) ||
      Number(b.name.toLowerCase() === name) - Number(a.name.toLowerCase() === name)
    );
  }

  const matches = stickers
    .filter((sticker) => {
      if (filter === mostUsed) {
        if (!usage[sticker.id]?.count) return false;
      } else if (filter && filter !== sticker.category) return false;
      if (terms.length > 1 && sticker.keywords.includes(compound)) return true;
      return terms.every((term) =>
        expressionTerms.has(term)
          ? sticker.keywords.includes(term)
          : sticker.keywords.some((word) => word.startsWith(term)),
      );
    })
    .sort(rank);

  if (!matches.length) return [];
  if (query.trim()) return [{ title: null, items: matches }];
  if (filter) return [{ title: filter, items: matches }];

  const top = matches.slice(0, mostUsedLimit).filter((sticker) => usage[sticker.id]?.count > 0);
  const groups = new Map<string, T[]>();
  if (top.length) groups.set(mostUsed, top);
  // Keep the rest of the grid in catalog order as the ranking changes.
  for (const sticker of stickers) {
    if (top.includes(sticker)) continue;
    const group = groups.get(sticker.category);
    if (group) group.push(sticker);
    else groups.set(sticker.category, [sticker]);
  }
  return [...groups].map(([title, items]) => ({ title, items }));
}
