import { LocalStorage } from "@raycast/api";

/** Fupi's limits: up to 10 tags a link, each 1 to 40 characters. */
export const MAX_TAGS = 10;
export const MAX_TAG_LENGTH = 40;

/** Tags typed into a text field, separated by commas. */
export function parseTags(text: string | undefined): string[] {
  return (text ?? "")
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
}

/**
 * Picked and typed tags as one list. Fupi treats names that differ only in
 * case as one tag, so keep the first spelling of each.
 */
export function mergeTags(...lists: string[][]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const tag of lists.flat()) {
    const name = tag.trim();
    const low = name.toLowerCase();
    if (!name || seen.has(low)) continue;
    seen.add(low);
    out.push(name);
  }
  return out;
}

/** What is wrong with the tags, or undefined when Fupi will take them. */
export function tagProblem(tags: string[]): string | undefined {
  if (tags.length > MAX_TAGS) return `Up to ${MAX_TAGS} tags a link`;
  const long = tags.find((t) => t.length > MAX_TAG_LENGTH);
  if (long) return `"${long}" is longer than ${MAX_TAG_LENGTH} characters`;
  return undefined;
}

const storageKey = (domain: string) => `last-tags:${domain.toLowerCase()}`;

/** The tags last used for a new link on this domain. */
export async function lastTags(domain: string): Promise<string[]> {
  const saved = await LocalStorage.getItem<string>(storageKey(domain));
  if (!saved) return [];
  try {
    const tags = JSON.parse(saved);
    return Array.isArray(tags)
      ? tags.filter((t): t is string => typeof t === "string")
      : [];
  } catch {
    return [];
  }
}

/** Remembers the tags of a new link, so the next one on its domain starts with them. */
export async function rememberTags(
  domain: string,
  tags: string[],
): Promise<void> {
  await LocalStorage.setItem(storageKey(domain), JSON.stringify(tags));
}
