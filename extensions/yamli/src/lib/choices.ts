/* The choices for one typed word, with the punctuation around it. */
import { type CandidateSource, type Engine } from "../engine/index.ts";

/** `text` is what gets written, punctuation included; `pick` is what the engine learns, if anything. */
export interface Choice {
  text: string;
  source: CandidateSource;
  /** The word exactly as typed. It is the first row, above the Arabic. */
  typed?: true;
  /** The row to write unless another is picked: what transliteration writes. */
  start?: true;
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
  // The sign makes a price of the 3m in €3m and 3m€, which is a word without it.
  if (/^\d+\p{L}/u.test(core!) && (/\p{Sc}$/u.test(lead!) || /^\p{Sc}/u.test(after!))) return undefined;
  return { lead: lead!, core: core!, trail: close + after! };
}

/** Whether Type Arabic learns picks for exactly `word`. */
export function isLearnable(word: string): boolean {
  return split(word)?.core === word && !/^\d+$/.test(word);
}

/** The index of the `start` row. */
export function startOf(choices: Choice[]): number {
  return Math.max(
    0,
    choices.findIndex((choice) => choice.start),
  );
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
    const choices = engine.suggest(core, { limit }).map(({ text, source }, index): Choice => {
      const start = index === 0 && ({ start: true } as const);
      if (number) return { text: before + text + after, source, ...start };
      const pick = { latin: core, arabic: text };
      if (text !== core) return { text: before + text + after, source, pick, ...start };
      // An amount like 10am stays as typed without being learned, unless Arabic was.
      return {
        text: word,
        source: "latin",
        typed: true,
        ...(!(start && engine.isAmount(core)) && { pick }),
        ...start,
      };
    });
    return [...choices.filter(({ typed }) => typed), ...choices.filter(({ typed }) => !typed)];
  }
  const written = engine.transliterate(word);
  if (written === word) return [{ text: word, source: "latin", typed: true, start: true }];
  return [
    { text: word, source: "latin", typed: true },
    { text: written, source: "generated", start: true },
  ];
}
