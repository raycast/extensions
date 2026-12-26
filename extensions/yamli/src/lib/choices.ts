/* The choices for one typed word, with the punctuation around it. */
import type { CandidateSource, Engine } from '../engine/index.ts';

/** `text` is what gets written, punctuation included; `pick` is what the engine learns, if anything. */
export interface Choice {
  text: string;
  source: CandidateSource;
  /** The word exactly as typed. It is the first row, above the Arabic. */
  typed?: true;
  pick?: { latin: string; arabic: string };
}

// ʼ is a letter to Unicode, but a quote here.
const PARTS = /^((?:ʼ|[^\p{L}\p{N}$])*)([\p{Script=Latin}\u0300-\u036f0-9'’‘ʼ$]*)(.*)$/su;
const MAX_WORD = 40;

/** The word without its punctuation, if it is one the engine can learn. */
function split(word: string): { lead: string; core: string; trail: string } | undefined {
  const [, lead, run, after] = PARTS.exec(word)!;
  let [, core, close] = /^(.*?)(['’‘ʼ]*)$/su.exec(run!)!;
  // 3' 6' 7' 9' are letters, unless the apostrophe closes a quote.
  if (close && !/['’‘ʼ]/.test(lead!) && /[3679]$/.test(core!)) {
    core += close[0]!;
    close = close.slice(1);
  }
  const readable = /\p{Script=Latin}/u.test(core!) || /^\d+$/.test(core!);
  if (!readable || core!.length > MAX_WORD || /[@#]/.test(lead!) || /[\p{L}\p{N}]/u.test(after!)) {
    return undefined;
  }
  return { lead: lead!, core: core!, trail: close + after! };
}

/** Whether Type Arabic learns picks for exactly `word`. */
export function isLearnable(word: string): boolean {
  return split(word)?.core === word && !/^\d+$/.test(word);
}

/**
 * The row to write unless another is picked: the first Arabic one, or the only one.
 * A number has no row for the word as typed, and stays first.
 */
export function startOf(choices: Choice[]): number {
  if (!choices[0]?.typed) return 0;
  const arabic = choices.findIndex(({ typed, text }) => !typed && !/\p{Script=Latin}/u.test(text));
  return arabic > 0 ? arabic : Math.min(1, choices.length - 1);
}

/** The rows in the order they are listed. */
export function choicesFor(engine: Engine, word: string, limit: number): Choice[] {
  if (!word) return [];
  const parts = split(word);
  if (parts) {
    const { lead, core, trail } = parts;
    const before = engine.transliterate(lead);
    const after = engine.transliterate(trail);
    // The engine writes a number without looking at picks, so none is learned for it.
    const number = /^\d+$/.test(core);
    const choices = engine.suggest(core, { limit }).map(({ text, source }): Choice => {
      if (number) return { text: before + text + after, source };
      const pick = { latin: core, arabic: text };
      // The engine may have learned to leave the word Latin.
      if (text === core) return { text: word, source: 'latin', typed: true, pick };
      return { text: before + text + after, source, pick };
    });
    return [...choices.filter(({ typed }) => typed), ...choices.filter(({ typed }) => !typed)];
  }
  const choices: Choice[] = [{ text: word, source: 'latin', typed: true }];
  const written = engine.transliterate(word);
  if (written !== word) choices.push({ text: written, source: 'generated' });
  return choices;
}
