import type { Lexicon } from './lexicon.ts';

/** Arabic letters U+0621..U+064A, after 0 for the word boundary. */
const SIZE = 43;
const SMOOTHING = 0.1;

export interface CharModel {
  /** log10 P(next | two before), all three as `letterCode` values. */
  log(a: number, b: number, next: number): number;
}

export const BOUNDARY = 0;

export function letterCode(text: string, at: number): number {
  return text.charCodeAt(at) - 0x620;
}

/** A character trigram model of the lexicon, each word weighted by its zipf. */
export function buildCharModel(lexicon: Lexicon): CharModel {
  const counts = new Float64Array(SIZE ** 3);
  const totals = new Float64Array(SIZE ** 2);
  for (let i = 0; i < lexicon.size; i++) {
    const word = lexicon.word(i);
    const weight = lexicon.zipf(i, 'both');
    let context = 0;
    for (let at = 0; at <= word.length; at++) {
      const next = at < word.length ? letterCode(word, at) : BOUNDARY;
      counts[context * SIZE + next]! += weight;
      totals[context]! += weight;
      context = (context % SIZE) * SIZE + next;
    }
  }
  return {
    log(a, b, next) {
      const context = a * SIZE + b;
      return Math.log10(
        (counts[context * SIZE + next]! + SMOOTHING) / (totals[context]! + SMOOTHING * SIZE),
      );
    },
  };
}
