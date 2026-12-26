/*
 * The lexicon is one string of words sorted by UTF-16 code unit. Each word is
 *
 *   <shared> <suffix letters> <egyptian> <msa>
 *
 * `shared` is how many letters it takes from the previous word. The suffix has at
 * least one letter; its last one comes from a second alphabet, which ends it.
 * `egyptian` and `msa` are zipf values in steps of 0.1. Every code is a character
 * that needs no escaping in a JavaScript string or inline <script>.
 * tools/lexicon/build_lexicon.py writes the same format.
 */
import type { Dialect } from "./types.ts";

/** words[lo..hi) share the first `depth` letters */
export interface Range {
  lo: number;
  hi: number;
  depth: number;
}

type Entry = [word: string, egyptian: number, msa: number];

/** Printable ASCII without space, quotes, backslash, backtick and `<`. */
const CODES = Array.from({ length: 94 }, (_, i) => String.fromCharCode(33 + i))
  .filter((c) => !`"'\\\`<`.includes(c))
  .join("");

/** U+0621-U+063A and U+0641-U+064A */
const LETTERS = "ءآأؤإئابةتثجحخدذرزسشصضطظعغفقكلمنهوىي";
const WORD = /^[\u0621-\u063A\u0641-\u064A]{1,15}$/;

const MIN_TENTHS = 5;
const MAX_TENTHS = 80;

/** Code unit -> value of each code character, -1 for anything else. */
const VALUES = new Int8Array(128).fill(-1);
for (let i = 0; i < CODES.length; i++) VALUES[CODES.charCodeAt(i)] = i;

/** How much rarer an Egyptian word counts when the user writes MSA. */
const EGYPTIAN_IN_MSA = 1.25;

export class Lexicon {
  private readonly words: string[];
  private readonly egyptian: Uint8Array;
  private readonly msa: Uint8Array;

  private constructor(words: string[], egyptian: Uint8Array, msa: Uint8Array) {
    this.words = words;
    this.egyptian = egyptian;
    this.msa = msa;
  }

  static decode(data: string): Lexicon {
    const words: string[] = [];
    const egyptian: number[] = [];
    const msa: number[] = [];
    let previous = "";
    let at = 0;
    const next = (): number => {
      const value = VALUES[data.charCodeAt(at++)] ?? -1;
      if (value < 0) throw corrupt(at - 1);
      return value;
    };
    while (at < data.length) {
      const shared = next();
      if (shared > previous.length) throw corrupt(at - 1);
      let word = previous.slice(0, shared);
      let code = next();
      for (; code < LETTERS.length; code = next()) word += LETTERS[code];
      if (code >= 2 * LETTERS.length) throw corrupt(at - 1);
      word += LETTERS[code - LETTERS.length];
      words.push(word);
      egyptian.push(next() + MIN_TENTHS);
      msa.push(next() + MIN_TENTHS);
      previous = word;
    }
    return new Lexicon(words, Uint8Array.from(egyptian), Uint8Array.from(msa));
  }

  static fromEntries(entries: Entry[]): Lexicon {
    return Lexicon.decode(encodeLexicon(entries));
  }

  get size(): number {
    return this.words.length;
  }

  root(): Range {
    return { lo: 0, hi: this.words.length, depth: 0 };
  }

  child(range: Range, letter: string): Range | undefined {
    const { depth } = range;
    // Only the first word of a range can end at `depth`; it has no letter there.
    const start = this.terminal(range) < 0 ? range.lo : range.lo + 1;
    const code = letter.charCodeAt(0);
    const lo = this.lowerBound(start, range.hi, depth, code);
    const hi = this.lowerBound(lo, range.hi, depth, code + 1);
    return lo < hi ? { lo, hi, depth: depth + 1 } : undefined;
  }

  /** Index of the word that ends exactly here, or -1. */
  terminal(range: Range): number {
    return range.lo < range.hi && this.words[range.lo]!.length === range.depth ? range.lo : -1;
  }

  indexOf(word: string): number {
    let lo = 0;
    let hi = this.words.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.words[mid]! < word) lo = mid + 1;
      else hi = mid;
    }
    return this.words[lo] === word ? lo : -1;
  }

  word(index: number): string {
    return this.words[index]!;
  }

  /** The two stored frequency columns of a word, in zipf units. */
  columns(index: number): { egyptian: number; msa: number } {
    return { egyptian: this.egyptian[index]! / 10, msa: this.msa[index]! / 10 };
  }

  /**
   * The frequency of a word in zipf units. `both` follows the dialect that uses
   * the word more: 0.9 of the higher value and 0.1 of the lower. `msa` keeps
   * Egyptian words reachable, 1.25 below their Egyptian value.
   */
  zipf(index: number, dialect: Dialect): number {
    const { egyptian, msa } = this.columns(index);
    if (dialect === "egyptian") return egyptian;
    if (dialect === "msa") return Math.max(msa, egyptian - EGYPTIAN_IN_MSA);
    return 0.9 * Math.max(egyptian, msa) + 0.1 * Math.min(egyptian, msa);
  }

  private lowerBound(lo: number, hi: number, depth: number, code: number): number {
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.words[mid]!.charCodeAt(depth) < code) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }
}

function corrupt(at: number): Error {
  return new Error(`Corrupt lexicon data at ${at}`);
}

function zipfCode(zipf: number): string {
  const tenths = Math.min(MAX_TENTHS, Math.max(MIN_TENTHS, Math.round(zipf * 10)));
  return CODES[tenths - MIN_TENTHS]!;
}

/** Test helper and format reference. */
export function encodeLexicon(entries: Entry[]): string {
  const sorted = [...entries].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  let previous = "";
  let data = "";
  for (const [word, egyptian, msa] of sorted) {
    if (!WORD.test(word)) throw new Error(`Cannot encode word: ${JSON.stringify(word)}`);
    if (word === previous) throw new Error(`Duplicate word: ${word}`);
    let shared = 0;
    while (shared < previous.length && previous[shared] === word[shared]) shared++;
    data += CODES[shared]!;
    for (let i = shared; i < word.length; i++) {
      const last = i === word.length - 1 ? LETTERS.length : 0;
      data += CODES[LETTERS.indexOf(word[i]!) + last]!;
    }
    data += zipfCode(egyptian) + zipfCode(msa);
    previous = word;
  }
  return data;
}
