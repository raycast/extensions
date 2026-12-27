/** Names and domains in what a person typed, selected or copied. */

/** The endings shown first: the ones most new names are registered in. */
export const POPULAR_ENDINGS = ["com", "ai", "io", "co", "app", "dev", "net", "org", "xyz", "me", "shop", "store"];

export const MOST_NAMES = 50;

const DOMAIN = /(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}/gi;

/** "The Quiet Fig" -> "thequietfig": the letters and digits a domain can carry. */
export function toLabel(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/^-+|-+$/g, "")
    .slice(0, 63);
}

/** "https://www.acme.com/about" and "acme.com" -> "acme.com". Null when the text is not one domain. */
export function toDomain(text: string): string | null {
  const host = text
    .trim()
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, "")
    .replace(/^www\./, "")
    .split(/[/?#:]/)[0];
  return host.match(DOMAIN)?.[0] === host ? host : null;
}

const BULLET = /^\s*(?:[-*\u2022\u2013]|\d+[.)])\s+/;

/**
 * The entries of a list: its bulleted or numbered lines when it has them, else its lines, and on a single line what
 * stands between commas. A line that ends in a colon introduces the list.
 */
function entriesOf(text: string): string[] {
  const lines = text.split(/\r?\n/).filter((line) => line.trim() && !/:[*_\s]*$/.test(line));
  const bulleted = lines.filter((line) => BULLET.test(line));
  if (bulleted.length > 1) return bulleted;
  return lines.length > 1 ? lines : lines.flatMap((line) => line.split(/[,;]/));
}

/** One line of a list without its bullet, number, bold marks and the explanation behind the name. */
function nameOnLine(line: string): string {
  return line
    .replace(BULLET, "")
    .replace(/[*_`"\u201c\u201d]/g, "")
    .split(/\s+[-\u2013\u2014|]\s+|[:(\t]/)[0]
    .trim();
}

/**
 * The domains to check for a text: the full domains in it, or else the name on each line with `ending` behind it.
 * A line of more than four words is a sentence and no name.
 */
export function domainsIn(text: string, ending: string): string[] {
  const written = (text.match(DOMAIN) ?? []).map((d) => d.toLowerCase().replace(/^www\./, ""));
  const domains =
    written.length > 0
      ? written
      : entriesOf(text)
          .map(nameOnLine)
          .filter((name) => name.length > 1 && name.split(/\s+/).length <= 4)
          .map(toLabel)
          .filter((label) => label.length > 1)
          .map((label) => `${label}.${ending}`);
  return [...new Set(domains)].slice(0, MOST_NAMES);
}
