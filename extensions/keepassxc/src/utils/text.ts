/**
 * Shortens a text to a maximum length, ending it with "…" if it is cut (without
 * the spaces the cut leaves before it)
 *
 * @param text - The text to shorten
 * @param max - The maximum length
 * @returns The text, shortened if longer than the maximum length
 */
const truncate = (text: string, max: number): string =>
  text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;

export { truncate };
