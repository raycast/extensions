/** Text as it is compared: no capitals, no accents. */
function folded(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

/**
 * Whether every word typed is somewhere in the text, in any order and as part of
 * a word. Nothing typed matches everything.
 */
export function containsWords(text: string, query: string): boolean {
  const searchable = folded(text);
  return folded(query)
    .split(/\s+/)
    .every((word) => searchable.includes(word));
}

/**
 * The items whose name matches. Names that start with the query come first,
 * because Enter acts on the first row: "ops" should not pick "devops".
 */
export function matchingByName<T>(items: T[], nameOf: (item: T) => string, query: string): T[] {
  const start = folded(query.trim());
  const matches = items.filter((item) => containsWords(nameOf(item), query));
  const startsWithQuery = (item: T) => folded(nameOf(item)).startsWith(start);
  return [...matches.filter(startsWithQuery), ...matches.filter((item) => !startsWithQuery(item))];
}
