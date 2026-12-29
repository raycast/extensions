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

/** Units that follow even one digit; am and ms do not, as 3am is عام and 5ms خمس. */
const UNIT =
  "(?:[kc]ms?|mm|kgs?|lbs?|mg|[kmgt]b|[kmg]hz|px|mph|kmh|kwh?|pm|mins|secs|hrs?|hours?|days?|weeks?|months?|years?|miles?|met(?:er|re)s?|usd|cad|aud|nzd|chf|jpy|cny|inr|eur|gbp|egp|sar|aed|kwd|qar)";

/** A number with separators and its unit, as a pattern: 1,000 and 10.5mins. */
export const DECIMAL = `(?<![\\p{L}\\p{N}])\\d+(?:[.,]\\d+)+(?:(?<=\\d\\d)[a-z]*|${UNIT}|[a-z]{0,3})(?![\\p{L}\\p{N}])`;

const AMOUNT = new RegExp(
  [
    // 0 and 1 stand for no letter.
    "^(?=.*\\p{L}).*[01]",
    // Hardly any word starts with two digits.
    "^\\d{2,}\\p{L}",
    `^\\d${UNIT}$`,
    // $ is the letter ش in $3r (شعر).
    "^\\$\\d(?:[kmb]$|\\d+[a-z]*$)",
  ].join("|"),
  "iu",
);

/** Words whose first letter people stretch: 77abibi. Any other doubled digit is a number, as in 77offers. */
const STRETCHED = new Set(
  "7abibi 7abebi 7abeebi 7abibti 7abibty 7abebti 7abebty 7abayeb 7ob 7elw 7elwa 7aga 7ader 3ashan 3alashan 3la 3ala 3an 3andi 3andy 3ayz 3ayez 3ayza 3arabi 3araby 3omri 3omry 3asal 5alas 5ales 2awi 2awy"
    .split(" ")
    .map(collapseDoubles),
);

/** Whether the digits of `word` are a number, as in 100USD and 10am, not letters as in 7abibi. */
export function isAmount(word: string): boolean {
  // Normalising drops 0 and 1, so 13ala would look like 3ala.
  const stretched = !/[01]/.test(word) && STRETCHED.has(collapseDoubles(normalizeLatin(word)));
  return AMOUNT.test(word) && !stretched;
}
