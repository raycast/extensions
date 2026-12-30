/**
 * Ignores case and accents like the server's search, so "uber" finds "Über".
 * Uppercasing last makes letters with two lowercase forms equal: "ς" and "σ", "ß" and "ss".
 */
export function fold(text: string) {
  return text
    .normalize("NFD")
    .replace(/\p{Mn}/gu, "")
    .toLowerCase()
    .toUpperCase();
}

/** `names` holds the folded filename of each entry, at the same position. */
export function filterEntries<T>(entries: T[], names: string[], query: string) {
  const needle = fold(query);
  if (!needle) return [];
  return entries.filter((_, i) => names[i].includes(needle));
}
