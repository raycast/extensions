/* The names and places a Latin word may spell, also when it writes letters as digits. */
import { nameKey, type Lexicon, type Name } from "./lexicon.ts";

/** The passport spellings of a digit, and the Arabic letters it asks for. */
const DIGITS: Readonly<Record<string, readonly [spellings: readonly string[], letters: RegExp]>> = {
  2: [["", "k", "q"], /[ءأإآؤئق]/],
  3: [["", "a"], /ع/],
  5: [["kh"], /خ/],
  6: [["t"], /ط/],
  7: [["h"], /ح/],
  8: [["gh"], /[غق]/],
  9: [["s"], /[صض]/],
};

/** The names filed under `latin`; one with digits counts only with a letter for each. */
export function namesOf(lexicon: Lexicon, latin: string): Name[] {
  const digits = [...new Set(latin.match(/\d/g))];
  let readings = [latin];
  for (const digit of digits) {
    // A digit is written the same way everywhere in the word.
    const [spellings = []] = DIGITS[digit] ?? [];
    readings = readings.flatMap((reading) => spellings.map((spelling) => reading.replaceAll(digit, spelling)));
  }
  const found = new Map<string, Name>();
  for (const key of new Set(readings.map(nameKey))) {
    for (const name of lexicon.names(key)) {
      if (digits.every((digit) => DIGITS[digit]![1].test(name.arabic))) {
        found.set(name.arabic, name);
      }
    }
  }
  return [...found.values()];
}
