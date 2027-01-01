import Fuse from "fuse.js";
import { byLengthAsc, Fzf } from "fzf";

import type { Entry } from "../keepassxc/xml-entries-parser";

/** The database (by path) and group to show the entries of, empty to show all of them */
interface Filter {
  path: string;
  group: string;
}

/** The options of the Fuse search, which tolerates typos */
const FUSE_OPTIONS = { keys: ["title", "username", "url", "group"], ignoreLocation: true, threshold: 0.3 };
/** The fields of an entry searched by fzf, which matches abbreviations */
const FZF_FIELDS = ["title", "username", "group"] as const;

/** A field term of the search syntax: its modifiers, its field, and its value (quoted or not) */
const FIELD_TERM = /(?<!\S)([-!+*]*)(user|u|title|t|url|group|g):(?:"([^"]*)"?|(\S*))/gi;
/** The field of an entry searched by each field name of the search syntax */
const FIELD_KEY: Record<string, keyof Entry> = {
  user: "username",
  u: "username",
  title: "title",
  t: "title",
  url: "url",
  group: "group",
  g: "group",
};

/**
 * Escapes the special characters of a string for use in a regular expression
 *
 * @param value - The string to escape
 * @returns The escaped string
 */
const escapeRegex = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Builds the regular expression of a field term
 *
 * Follows the KeePassXC search syntax: `*` treats the value as a regular expression,
 * `+` requires an exact match, otherwise the value is a case-insensitive "contains"
 * supporting the `*` (anything), `?` (one character) and `|` (OR) wildcards
 *
 * @param modifiers - The modifiers preceding the field (`-`, `!`, `+`, `*`)
 * @param value - The value of the field term
 * @returns The regular expression matching the field value
 */
const termRegex = (modifiers: string, value: string): RegExp => {
  if (modifiers.includes("*")) {
    try {
      return new RegExp(value, "i");
    } catch {
      return new RegExp(escapeRegex(value), "i");
    }
  }
  const pattern = value
    .split("|")
    .map((alt) => escapeRegex(alt).replace(/\\\*/g, ".*").replace(/\\\?/g, "."))
    .join("|");
  return new RegExp(modifiers.includes("+") ? `^(?:${pattern})$` : pattern, "i");
};

/**
 * Parses a search query using the KeePassXC search syntax for the username, title, URL and group fields
 *
 * Field terms (`user:`/`u:`, `title:`/`t:`, `url:`, `group:`/`g:`) are extracted from the query and combined
 * with AND. A term preceded by `-` or `!` excludes matching entries. Values with spaces can be
 * quoted. The remaining text is returned for free-text search
 *
 * @param searchText - The search bar text
 * @returns A predicate checking an entry against the field terms, and the remaining free text
 */
const parseSearchQuery = (searchText: string): { matches: (entry: Entry) => boolean; text: string } => {
  const terms = [...searchText.matchAll(FIELD_TERM)].map(([, modifiers, field, quoted, word]) => ({
    key: FIELD_KEY[field.toLowerCase()],
    exclude: /[-!]/.test(modifiers),
    regex: termRegex(modifiers, quoted ?? word),
  }));
  return {
    matches: (entry) => terms.every(({ key, exclude, regex }) => regex.test(entry[key]) !== exclude),
    text: searchText.replace(FIELD_TERM, "").trim(),
  };
};

/**
 * Searches entries for a single term
 *
 * fzf results (abbreviations) come first: titles starting with the term, then by score across
 * the title, username and group. The remaining Fuse results (typos) follow
 *
 * @param entries - The KeePass database entries to search
 * @param term - The search term
 * @returns The matching entries, best first
 */
const searchEntries = <T extends Entry>(entries: T[], term: string): T[] => {
  const fzfResults = FZF_FIELDS.flatMap((field) =>
    new Fzf<Entry[]>(entries, {
      casing: "case-insensitive",
      tiebreakers: [byLengthAsc<Entry>],
      selector: (entry) => entry[field],
    })
      .find(term)
      .map((result) => ({ ...result, titleStart: field === "title" && result.start === 0 })),
  ).sort((a, b) => Number(b.titleStart) - Number(a.titleStart) || b.score - a.score);
  const results = [...fzfResults, ...new Fuse(entries, FUSE_OPTIONS).search(term)];
  // the items are the given entries, which fzf only types as `Entry`
  return [...new Set(results.map((result) => result.item as T))];
};

/**
 * Filters and searches the entries of the databases, as Search lists them
 *
 * Entries without title are left out. The field terms of the search text
 * are applied first, then each word of the remaining text narrows down the
 * results of the previous one
 *
 * @param entries - The entries of every database, with the path of their database
 * @param filter - The database and group to show the entries of
 * @param searchText - The search bar text
 * @returns The matching entries, best first if there is text to search
 */
const filterEntries = <T extends Entry & { databasePath: string }>(
  entries: T[],
  filter: Filter,
  searchText: string,
): T[] => {
  const query = parseSearchQuery(searchText);
  const matchingEntries = entries.filter(
    (entry) =>
      (filter.path === "" || entry.databasePath === filter.path) &&
      // the group and its subgroups, not the groups only starting with its name
      (filter.group === "" || entry.group === filter.group || entry.group.startsWith(`${filter.group}/`)) &&
      entry.title !== "" &&
      query.matches(entry),
  );
  // each term narrows down the results of the previous one
  return query.text ? query.text.split(/\s+/).reduce(searchEntries, matchingEntries) : matchingEntries;
};

export type { Filter };
export { filterEntries, parseSearchQuery, searchEntries };
