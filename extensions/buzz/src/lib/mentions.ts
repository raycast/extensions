import { containsWords } from "./text-match";
import type { Mention } from "./types";

/**
 * Whether every word typed is somewhere in who sent the mention, where, or what
 * it said. Words can come in any order and be parts of words, because what
 * people remember is "Ana, something about a budget".
 *
 * Raycast's own filtering is not used: it works on a row's title and keywords,
 * and this has to hold for the whole message and say which rows are left. The
 * `@` lets any part of a name be typed the way Buzz writes a mention; `place`
 * has its own `#`.
 */
export function matchesMention({ authorName, place, content }: Mention, query: string): boolean {
  return containsWords(`${authorName.replace(/(^|\s)/g, "$1@")}\n${place}\n${content}`, query);
}
