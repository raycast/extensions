const MAX_LENGTH = 40;

/** Latin input as the rules expect it: lower case, a-z 2-9 and ', no long stretches. */
export function normalizeLatin(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[’‘ʼ`]/g, "'")
    .replace(/\$/g, "sh")
    .replace(/[^a-z2-9']/g, "")
    .replace(/(.)\1{2,}/g, "$1$1")
    .slice(0, MAX_LENGTH);
}

/** Writes every repeated character once, so that stretched and doubled spellings meet. */
export function collapseDoubles(latin: string): string {
  return latin.replace(/(.)\1+/g, "$1");
}

/** What follows a number, even one digit, as a unit. */
const UNIT =
  "(?:[kc]ms?|mm|kgs?|mg|[kmgt]b|pm|mins|secs|hrs?|hours?|days?|weeks?|months?|years?|usd|egp|sar|aed|eur|gbp)";

/** A number with separators and its unit, as a pattern: 1,000 and 10.5mins. */
export const DECIMAL = `(?<![\\p{L}\\p{N}])\\d+(?:[.,]\\d+)+(?:${UNIT}|[a-z]{0,3})(?![\\p{L}\\p{N}])`;

const AMOUNT = new RegExp(
  [
    // 0 and 1 stand for no letter.
    "^(?=.*\\p{L}).*[01]",
    `^\\d+${UNIT}$`,
    // $ is the letter ش in $3r (شعر).
    "^\\$\\d(?:[kmb]$|\\d+[a-z]*$)",
    // After one digit, as in 3am (عام), these may be a word.
    "^\\d{2,}(?:[a-z]|am|ml|st|nd|rd|th|min|sec)$",
  ].join("|"),
  "iu",
);

/** Whether the digits of `word` are a number, as in 100USD and 10am, not letters as in 7abibi. */
export function isAmount(word: string): boolean {
  return AMOUNT.test(word);
}
