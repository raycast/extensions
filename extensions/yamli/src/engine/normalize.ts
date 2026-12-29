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

/** Whether the digits of `word` are a number, as in 100USD and 10am, not letters as in 7abibi. */
export function isAmount(word: string): boolean {
  return AMOUNT.test(word);
}

/** A doubled digit that may be a letter, being before a vowel and not before something counted. */
const STRETCHED =
  /^(\d)\1(?!(?:euro|acre|item|inch|ounce|user|order|event|email|album|episode|employee|issue|image|answer|article|hour|adult|artist|author|entr|error|exam|option|object|update|upload|account|action|address|agent)(?:s|es|ies)?$)[aeiou]\p{L}{3,}$/iu;

/** Whether an amount may be a stretched word instead, as 77abibi is 7abibi. */
export function isStretched(word: string): boolean {
  return STRETCHED.test(word);
}
