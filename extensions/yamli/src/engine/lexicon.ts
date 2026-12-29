/*
 * The lexicon is one string, `<words>[ <names> <articled>]`: its parts are separated
 * by a space, which no code uses. A string without a space has no names.
 *
 * `words` are sorted by UTF-16 code unit. Each word is
 *
 *   <shared> <suffix letters> <egyptian> <msa>
 *
 * `shared` is how many letters it takes from the previous word. The suffix has at
 * least one letter; its last one comes from a second alphabet, which ends it.
 * `egyptian` and `msa` are zipf values in steps of 0.1.
 *
 * `names` are Latin keys with an Arabic spelling each, sorted by key and then Arabic:
 *
 *   <shared> <rest of the key> <arabic> <zipf>
 *
 * Key letters are a-z as codes 0-25, and the last one is 26 higher. `shared` is at
 * most one less than the length of the previous key, so at least one letter follows,
 * also for a key equal to the previous one. Arabic letters are coded as in words.
 *
 * `articled` are Arabic words one after another, coded the same way: the places that
 * are written with ال.
 *
 * Every code is a character that needs no escaping in a JavaScript string or inline <script>.
 * tools/lexicon/build_lexicon.py writes the same format.
 */
import type { Dialect } from "./types.ts";

/** words[lo..hi) share the first `depth` letters */
export interface Range {
  lo: number;
  hi: number;
  depth: number;
}

/** An Arabic spelling of a name or place. */
export interface Name {
  arabic: string;
  zipf: number;
}

type Entry = [word: string, egyptian: number, msa: number];
type NameEntry = [key: string, arabic: string, zipf: number];

/** Printable ASCII without space, quotes, backslash, backtick and `<`. */
const CODES = Array.from({ length: 94 }, (_, i) => String.fromCharCode(33 + i))
  .filter((c) => !`"'\\\`<`.includes(c))
  .join("");

/** U+0621-U+063A and U+0641-U+064A */
const LETTERS = "ءآأؤإئابةتثجحخدذرزسشصضطظعغفقكلمنهوىي";
const WORD = /^[\u0621-\u063A\u0641-\u064A]{1,15}$/;
const KEY_LETTERS = "abcdefghijklmnopqrstuvwxyz";
const KEY = /^[a-z]{1,15}$/;

const MIN_TENTHS = 5;
const MAX_TENTHS = 80;

/** Code unit -> value of each code character, -1 for anything else. */
const VALUES = new Int8Array(128).fill(-1);
for (let i = 0; i < CODES.length; i++) VALUES[CODES.charCodeAt(i)] = i;

/** How much rarer an Egyptian word counts when the user writes MSA. */
const EGYPTIAN_IN_MSA = 1.25;

/**
 * The spelling names are filed under: yy -> ij, y -> i, oo and ou -> u, then repeated i
 * and doubled non-vowels single.
 */
export function nameKey(latin: string): string {
  return latin
    .replaceAll("yy", "ij")
    .replaceAll("y", "i")
    .replaceAll("oo", "u")
    .replaceAll("ou", "u")
    .replace(/ii+/g, "i") // so that "sayid" is filed with "said"
    .replace(/([^aeiou])\1+/g, "$1");
}

export class Lexicon {
  private readonly words: string[];
  private readonly egyptian: Uint8Array;
  private readonly msa: Uint8Array;
  private readonly byKey: ReadonlyMap<string, readonly Name[]>;
  private readonly articledWords: ReadonlySet<string>;

  private constructor(
    words: string[],
    egyptian: Uint8Array,
    msa: Uint8Array,
    byKey: ReadonlyMap<string, readonly Name[]>,
    articledWords: ReadonlySet<string>,
  ) {
    this.words = words;
    this.egyptian = egyptian;
    this.msa = msa;
    this.byKey = byKey;
    this.articledWords = articledWords;
  }

  static decode(data: string): Lexicon {
    const parts = data.split(" ");
    if (parts.length !== 1 && parts.length !== 3) throw corrupt(data.length);
    const [wordData, nameData = "", articledData = ""] = parts as [string, string?, string?];

    const words: string[] = [];
    const egyptian: number[] = [];
    const msa: number[] = [];
    let previous = "";
    let reader = new Reader(wordData, 0);
    while (!reader.done) {
      previous = reader.word(reader.shared(previous, previous.length), LETTERS);
      words.push(previous);
      egyptian.push(reader.tenths());
      msa.push(reader.tenths());
    }

    const byKey = new Map<string, Name[]>();
    let key = "";
    reader = new Reader(nameData, wordData.length + 1);
    while (!reader.done) {
      key = reader.word(reader.shared(key, key.length - 1), KEY_LETTERS);
      const name = { arabic: reader.word("", LETTERS), zipf: reader.tenths() / 10 };
      const names = byKey.get(key);
      if (names) names.push(name);
      else byKey.set(key, [name]);
    }

    const articledWords = new Set<string>();
    reader = new Reader(articledData, wordData.length + nameData.length + 2);
    while (!reader.done) articledWords.add(reader.word("", LETTERS));

    return new Lexicon(words, Uint8Array.from(egyptian), Uint8Array.from(msa), byKey, articledWords);
  }

  static fromEntries(entries: Entry[], names?: NameEntry[], articled?: string[]): Lexicon {
    return Lexicon.decode(encodeLexicon(entries, names, articled));
  }

  /** The names filed under exactly this `nameKey`, in Arabic order, not by zipf. */
  names(key: string): readonly Name[] {
    return this.byKey.get(key) ?? [];
  }

  /** Whether the word is a place that is written with ال: أردن. */
  articled(word: string): boolean {
    return this.articledWords.has(word);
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

/** Reads the codes of one part of the data; `offset` is where the part starts. */
class Reader {
  private readonly data: string;
  private readonly offset: number;
  private at = 0;

  constructor(data: string, offset: number) {
    this.data = data;
    this.offset = offset;
  }

  get done(): boolean {
    return this.at >= this.data.length;
  }

  /** The start of the previous word that the next one takes, at most `limit` letters. */
  shared(previous: string, limit: number): string {
    const length = this.next();
    if (length > Math.max(limit, 0)) throw this.fail();
    return previous.slice(0, length);
  }

  /** `start` and the letters that follow, up to and including a last letter. */
  word(start: string, letters: string): string {
    let word = start;
    let code = this.next();
    for (; code < letters.length; code = this.next()) word += letters[code];
    if (code >= 2 * letters.length) throw this.fail();
    return word + letters[code - letters.length];
  }

  tenths(): number {
    return this.next() + MIN_TENTHS;
  }

  private next(): number {
    const value = VALUES[this.data.charCodeAt(this.at++)] ?? -1;
    if (value < 0) throw this.fail();
    return value;
  }

  /** An error at the code read last. */
  private fail(): Error {
    return corrupt(this.offset + this.at - 1);
  }
}

function zipfCode(zipf: number): string {
  const tenths = Math.min(MAX_TENTHS, Math.max(MIN_TENTHS, Math.round(zipf * 10)));
  return CODES[tenths - MIN_TENTHS]!;
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function sharedLength(previous: string, word: string): number {
  let shared = 0;
  while (shared < previous.length && previous[shared] === word[shared]) shared++;
  return shared;
}

/** The letters of a word as codes, the last one from the second alphabet. */
function letterCodes(word: string, letters: string): string {
  let data = "";
  for (let i = 0; i < word.length; i++) {
    const last = i === word.length - 1 ? letters.length : 0;
    data += CODES[letters.indexOf(word[i]!) + last]!;
  }
  return data;
}

function arabicCodes(word: string): string {
  if (!WORD.test(word)) throw new Error(`Cannot encode word: ${JSON.stringify(word)}`);
  return letterCodes(word, LETTERS);
}

function encodeWords(entries: Entry[]): string {
  const sorted = [...entries].sort(([a], [b]) => compare(a, b));
  let previous = "";
  let data = "";
  for (const [word, egyptian, msa] of sorted) {
    if (!WORD.test(word)) throw new Error(`Cannot encode word: ${JSON.stringify(word)}`);
    if (word === previous) throw new Error(`Duplicate word: ${word}`);
    const shared = sharedLength(previous, word);
    data += CODES[shared]! + letterCodes(word, LETTERS).slice(shared);
    data += zipfCode(egyptian) + zipfCode(msa);
    previous = word;
  }
  return data;
}

function encodeNames(names: NameEntry[]): string {
  const sorted = [...names].sort(([a, x], [b, y]) => compare(a, b) || compare(x, y));
  let previous = "";
  let previousArabic = "";
  let data = "";
  for (const [key, arabic, zipf] of sorted) {
    if (!KEY.test(key)) throw new Error(`Cannot encode key: ${JSON.stringify(key)}`);
    if (key === previous && arabic === previousArabic) {
      throw new Error(`Duplicate name: ${key} ${arabic}`);
    }
    const shared = Math.max(0, Math.min(sharedLength(previous, key), previous.length - 1));
    data += CODES[shared]! + letterCodes(key, KEY_LETTERS).slice(shared);
    data += arabicCodes(arabic) + zipfCode(zipf);
    previous = key;
    previousArabic = arabic;
  }
  return data;
}

/** Test helper and format reference. */
export function encodeLexicon(entries: Entry[], names: NameEntry[] = [], articled: string[] = []): string {
  const words = encodeWords(entries);
  if (names.length === 0 && articled.length === 0) return words;
  return `${words} ${encodeNames(names)} ${articled.map(arabicCodes).join("")}`;
}
