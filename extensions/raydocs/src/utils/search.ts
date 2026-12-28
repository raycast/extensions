import { Link } from "@/types";
import { mapLinesOutsideCodeFences } from "@/utils/content";

export type PageHeadings = {
  title: string;
  headings: string[];
};

export type SearchResult = {
  link: Link;
  /** The heading that matched, when the title alone did not. */
  heading?: string;
};

type Heading = {
  text: string;
  words: string[];
  /** On so many pages ("Example", "Props") that it only helps next to a page title. */
  common: boolean;
};

/** The number of pages that makes a heading common. */
const COMMON_HEADING_PAGES = 8;

/** Reads the docs' full-text export, where every `#` heading starts a new page. */
export function parseHeadings(text: string): PageHeadings[] {
  const pages: PageHeadings[] = [];

  mapLinesOutsideCodeFences(text, (line) => {
    const match = line.match(/^(#{1,4}) (.+)$/);
    if (match) {
      const title = match[2]
        .replaceAll(/\[([^\]]*)\]\([^)]*\)/g, "$1")
        .replaceAll(/[`\\*]/g, "")
        .trim();
      if (match[1] === "#") pages.push({ title, headings: [] });
      else pages.at(-1)?.headings.push(title);
    }
    return line;
  });

  return pages.map(({ title, headings }) => ({ title, headings: [...new Set(headings)] }));
}

/** Splits "useSQL" into "use" and "sql", and "OAuth.Options" into "o", "auth" and "options". */
function toWords(text: string): string[] {
  return text
    .replaceAll(/([a-z])([A-Z0-9])/g, "$1 $2")
    .replaceAll(/([A-Z])([A-Z][a-z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/** Whether every term starts at a word in `words`. A term may run on, so "usesql" matches "use sql". */
function matches(words: string[], terms: string[]): boolean {
  return terms.every((term) => words.some((_, index) => words.slice(index).join("").startsWith(term)));
}

/**
 * Ranks pages by title, then by the headings inside them. Links that rank the same keep their
 * order. URLs are not searched: they all share a domain, so they match almost anything.
 */
export function searchLinks(links: Link[], headingsById: Map<string, Heading[]>, query: string): SearchResult[] {
  const terms = query
    .toLowerCase()
    .split(/\s+/)
    .map((term) => term.replaceAll(/[^a-z0-9]/g, ""))
    .filter(Boolean);
  if (terms.length === 0) return links.map((link) => ({ link }));

  const phrase = terms.join("");

  const rank = (link: Link): (SearchResult & { score: number }) | undefined => {
    const titleWords = toWords(link.title);
    const title = titleWords.join("");
    if (title === phrase) return { link, score: 0 };
    if (title.startsWith(phrase)) return { link, score: 1 };
    if (matches(titleWords, terms)) return { link, score: 2 };

    const headings = headingsById.get(link.id) ?? [];
    const distinct = headings.filter(({ common }) => !common);
    const titleHelps = terms.some((term) => matches(titleWords, [term]));
    const candidates = [
      distinct.find(({ words }) => words.join("") === phrase),
      distinct.find(({ words }) => words.join("").endsWith(phrase) && matches(words, [phrase])),
      distinct.find(({ words }) => matches(words, terms)),
      titleHelps ? headings.find(({ words }) => matches([...titleWords, ...words], terms)) : undefined,
    ];
    const best = candidates.findIndex(Boolean);
    if (best !== -1) return { link, heading: candidates[best]?.text, score: 3 + best };
  };

  return links
    .map(rank)
    .filter((result) => result !== undefined)
    .sort((a, b) => a.score - b.score);
}

/**
 * Two pages can share a title ("Getting Started"), so equal titles are paired in the order they
 * appear. `links` must be the full table of contents in its original order.
 */
export function matchHeadingsToLinks(links: Link[], pages: PageHeadings[]): Map<string, Heading[]> {
  const pageCounts = new Map<string, number>();
  for (const heading of pages.flatMap((page) => page.headings)) {
    pageCounts.set(heading, (pageCounts.get(heading) ?? 0) + 1);
  }

  const unused = [...pages];
  const headingsById = new Map<string, Heading[]>();
  for (const link of links) {
    const index = unused.findIndex((page) => page.title === link.title);
    if (index === -1) continue;

    const [{ headings }] = unused.splice(index, 1);
    headingsById.set(
      link.id,
      headings.map((text) => ({
        text,
        words: toWords(text),
        common: (pageCounts.get(text) ?? 0) >= COMMON_HEADING_PAGES,
      })),
    );
  }
  return headingsById;
}
