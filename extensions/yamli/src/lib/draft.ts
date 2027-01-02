/* The sentence in the search bar. The bar only reports its whole text, sometimes late. */
import type { Engine } from "../engine/index.ts";
import { markedBar, unmarked } from "./direction.ts";

/** A finished word: what was typed and what is written for it. `taught` is the pick it made. */
export interface Token {
  raw: string;
  arabic: string;
  taught?: { latin: string; arabic: string };
}

/** `current` is the unfinished word in the bar; `source` is what its choices come from. */
export interface Draft {
  tokens: readonly Token[];
  current: string;
  source: string;
  /** The pick of a finished word that is open again. */
  taught?: Token["taught"];
  /** The finished words behind `current`, when it is typed in the middle. */
  after: readonly Token[];
}

export const EMPTY: Draft = { tokens: [], current: "", source: "", after: [] };

export function barText({ tokens, current, after }: Draft): string {
  const words = [...tokens.map((token) => token.arabic), current];
  if (!after.length) return words.join(" ");
  // The space at the end stays, so that the last word does not look opened.
  return [...words, ...after.map((token) => token.arabic)].filter(Boolean).join(" ") + " ";
}

/** A word that still stands in the bar: `written` is its text there. */
interface Kept {
  token: Token;
  written: string;
  unfinished?: boolean;
}

/** The words of a draft in order; `unfinished` is the current one, told apart by identity. */
function wordsOf({ tokens, current, source, taught, after }: Draft): {
  words: Token[];
  unfinished?: Token;
} {
  if (!current) return { words: [...tokens, ...after] };
  const unfinished: Token = { raw: source, arabic: current, ...(taught && { taught }) };
  return { words: [...tokens, unfinished, ...after], unfinished };
}

/** Whether `text` starts with `word`, followed by white space or the end. */
function startsWithWord(text: string, word: string): boolean {
  return text.startsWith(word) && /^(\s|$)/.test(text.slice(word.length));
}

/** Whether `text` ends with `word`, after white space or the start. */
function endsWithWord(text: string, word: string): boolean {
  return text.endsWith(word) && /(^|\s)$/.test(text.slice(0, -word.length));
}

/** Whether `word`, which may be a phrase, stands as a word anywhere in `text`. */
function hasWord(text: string, word: string): boolean {
  return ` ${text.split(/\s+/).join(" ")} `.includes(` ${word} `);
}

/** The draft once the bar holds `text`; `finish` writes each newly finished word. */
export function edit(draft: Draft, text: string, finish: (word: string) => string): Draft {
  const { words, unfinished } = wordsOf(draft);

  /**
   * What stands for `word` where `stands`, in the `unmatched` text: its Arabic, or its Latin word
   * when the bar has not caught up. It has, if the Arabic is still there or the Latin word is the
   * text of one of the `others`. The current word only stands as it is.
   */
  const locate = (
    word: Token,
    others: readonly Token[],
    unmatched: string,
    stands: (text: string) => boolean,
  ): string | undefined => {
    if (stands(word.arabic)) return word.arabic;
    const late =
      word !== unfinished && !hasWord(unmatched, word.arabic) && !others.some((other) => other.arabic === word.raw);
    return late && stands(word.raw) ? word.raw : undefined;
  };

  /** `gap` is the white space between the word and what follows it. */
  const keep = (token: Token, written: string, gap: number): Kept => {
    if (token !== unfinished) return { token, written };
    // Space closes it. In the middle there already is one, so it takes two.
    if (gap < (draft.after.length ? 2 : 1)) return { token, written, unfinished: true };
    // A word that was opened again keeps what it was written from, and its pick.
    const reopened = token.raw !== token.arabic || token.taught !== undefined;
    return { token: reopened ? token : { ...token, arabic: finish(token.arabic) }, written };
  };

  let rest = text.trimStart();
  const start: Kept[] = [];
  for (const [i, word] of words.entries()) {
    const written = locate(word, words.slice(i + 1), rest, (w) => startsWithWord(rest, w));
    if (written === undefined) break;
    const next = rest.slice(written.length);
    start.push(keep(word, written, next.length - next.trimStart().length));
    rest = next.trimStart();
  }

  // What still stands at the end is kept too.
  const end: Kept[] = [];
  for (let i = words.length - 1; i >= start.length; i--) {
    const trimmed = rest.trimEnd();
    const others = words.slice(start.length, i);
    const written = locate(words[i]!, others, trimmed, (w) => endsWithWord(trimmed, w));
    if (written === undefined) break;
    end.unshift(keep(words[i]!, written, rest.length - trimmed.length));
    rest = trimmed.slice(0, -written.length);
  }

  // The last new word is being typed, unless a space closed it: two before the words behind it.
  const added = rest.split(/\s+/).filter(Boolean);
  const gap = rest.length - rest.trimEnd().length;
  const typing = gap < (end.length ? 2 : 1) ? added.pop() : undefined;
  const finished = added.map((raw) => ({ token: { raw, arabic: finish(raw) }, written: raw }));
  const kept: Kept[] = [...start, ...finished, ...end];

  if (typing !== undefined) {
    // It takes over: an earlier unfinished word stays as it was.
    const before = [...start, ...finished].map((word) => word.token);
    const after = end.map((word) => word.token);
    return { tokens: before, current: typing, source: typing, after };
  }
  let open = kept.findIndex((word) => word.unfinished);
  // With no space after it, the last word is open again.
  if (open < 0 && !/\s$/.test(text)) open = kept.length - 1;
  const tokens = kept.map((word) => word.token);
  if (open < 0) return { ...EMPTY, tokens };

  const { token, written } = kept[open]!;
  return {
    tokens: tokens.slice(0, open),
    current: written,
    source: token.raw,
    ...(written === token.arabic && token.taught && { taught: token.taught }),
    after: tokens.slice(open + 1),
  };
}

/** Finishes the current word as `arabic`. */
export function commit(draft: Draft, arabic: string, taught?: Token["taught"]): Draft {
  const token: Token = { raw: draft.source, arabic, ...(taught && { taught }) };
  return { ...EMPTY, tokens: [...draft.tokens, token, ...draft.after] };
}

/** Clears the current word, or else opens the last finished one as it was typed. */
export function undo(draft: Draft): { draft: Draft; undone?: Token } {
  const all = [...draft.tokens, ...draft.after];
  if (draft.current) return { draft: { ...EMPTY, tokens: all } };
  const undone = all.at(-1);
  if (!undone) return { draft };
  const tokens = all.slice(0, -1);
  return { draft: { ...EMPTY, tokens, current: undone.raw, source: undone.raw }, undone };
}

/** The Arabic to paste, with `last` instead of the current word if given. */
export function sentence(
  { join }: Pick<Engine, "join">,
  { tokens, current, source, after }: Draft,
  last = current,
): string {
  const words = [...tokens, { raw: source, arabic: last }, ...after];
  return join(words.filter((word) => word.arabic).map(({ raw, arabic }) => ({ latin: raw, arabic })));
}

export function typed({ tokens, source, after }: Draft): string {
  const words = [...tokens.map((token) => token.raw), source, ...after.map((token) => token.raw)];
  return words.filter(Boolean).join(" ");
}

const wordsIn = (text: string): string => text.trim().split(/\s+/).join(" ");

/**
 * What the bar is to show, marked for direction, once it showed `shown` and reported `reported`.
 * New text sends the cursor to the end, so with the same words an edit in the middle stays as it
 * is, with its white space. So does the end while a word is typed there, but for a mark that lost
 * the space after it.
 */
export function shownText(draft: Draft, reported: string, shown: string): string {
  const text = barText(draft);
  const plain = unmarked(reported);
  if (wordsIn(plain) !== wordsIn(text)) return markedBar(text);
  const atEnd = reported.startsWith(shown) || shown.startsWith(reported);
  const typing = draft.current && plain.at(-1) === reported.at(-1);
  return atEnd && !typing ? markedBar(plain) : reported;
}
