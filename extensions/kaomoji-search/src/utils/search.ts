import { lib } from "asciilib";
import glyphy from "../emoticons.json";
import { SearchResult } from "../types";

interface AsciiLibEntry {
  name: string;
  entry: string;
  keywords: string[];
  category: string;
}

const ASCIILIB_CATEGORIES: Record<string, string> = {
  animal: "Animals",
  behavior: "Behavior",
  emotion: "Emotion",
  food: "Food",
  holiday: "Holiday",
  people: "People",
};
const OTHER = "Other";

const asciilib = Object.values(lib) as AsciiLibEntry[];

// A face that is in both sources keeps its asciilib name and keywords as search terms.
const asciilibTerms = new Map<string, string>();
for (const entry of asciilib) {
  asciilibTerms.set(
    entry.entry,
    [asciilibTerms.get(entry.entry), entry.name, ...entry.keywords].filter(Boolean).join(" "),
  );
}

const index: { result: SearchResult; haystack: string }[] = [];
const ids = new Set<string>();
const glyphySymbols = new Set<string>();

function add(symbol: string, name: string, category: string, terms = "") {
  const id = `${symbol}-${name}`;
  if (ids.has(`${category}:${id}`)) return;
  ids.add(`${category}:${id}`);
  index.push({
    result: { id, name: symbol, description: name, category },
    haystack: `${name} ${category} ${terms}`.toLowerCase(),
  });
}

for (const category of glyphy) {
  for (const emoticon of category.emoticons) {
    glyphySymbols.add(emoticon.symbol);
    add(emoticon.symbol, emoticon.name, category.title, asciilibTerms.get(emoticon.symbol));
  }
}

for (const entry of asciilib) {
  if (glyphySymbols.has(entry.entry)) continue;
  add(entry.entry, entry.name, ASCIILIB_CATEGORIES[entry.category] ?? OTHER, entry.keywords.join(" "));
}

export const categories = [
  ...glyphy.map((category) => category.title),
  ...Object.values(ASCIILIB_CATEGORIES).sort(),
  OTHER,
];

const categoryOrder = new Map(categories.map((category, i) => [category, i]));
index.sort((a, b) => (categoryOrder.get(a.result.category) ?? 0) - (categoryOrder.get(b.result.category) ?? 0));

// One entry per face, for usage ranking. Sorted in place by useFrecencySorting.
const seenNames = new Set<string>();
export const uniqueKaomoji = index
  .map(({ result }) => result)
  .filter((result) => !seenNames.has(result.name) && seenNames.add(result.name));

export function browse(category: string): SearchResult[] {
  return index.filter(({ result }) => !category || result.category === category).map(({ result }) => result);
}

// Matches part of a face, or every word against the name, keywords and category.
export function search(searchText: string, category: string): SearchResult[] {
  const query = searchText.trim().toLowerCase();
  const words = query.split(/\s+/).filter(Boolean);
  const seen = new Set<string>();

  return index
    .filter(({ result }) => !category || result.category === category)
    .filter(
      ({ result, haystack }) =>
        result.name.toLowerCase().includes(query) || words.every((word) => haystack.includes(word)),
    )
    .map(({ result }) => result)
    .filter((result) => !seen.has(result.name) && seen.add(result.name));
}
