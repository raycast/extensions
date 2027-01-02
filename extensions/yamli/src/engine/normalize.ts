import {
  AMOUNT_PATTERN,
  CODE_PATTERN,
  isSymbol,
  MEASURE_PATTERN,
  MEASURES,
  RARE_UNITS,
  RATE_PATTERN,
  SCALE_PATTERN,
  UNITS,
} from "./units.ts";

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

/**
 * One digit and a unit, but in small letters more often a common word without its
 * vowels: 3am عام, 3ml عمل, 7lm حلم. In doubt it is a number, as a measurement turned
 * into a word is worse than a word that stays as typed.
 */
const VOWELLESS: ReadonlySet<string> = new Set(
  (
    "2lm 2tl 3am 3bar 3bd 3dl 3em 3l 3le 3lm 3m 3ma 3mar 3mi 3ml 3mo 3nd 3omr 3rs 3sr 3tl 3yd 3yen " +
    "5bar 5ms 5yer 7bit 7gr 7l 7lm 7ma 7mar 7omr 7sana 7yen 8lm 8yer 9lm"
  ).split(" "),
);

/** The country before a dollar sign: US$5, A$5. */
const DOLLARS = "(?:us|au?|ca?|hk|nz|sg?|nt|mx|r)";
/** Codes written before a price where one digit after them may be a letter: sar7. */
const MORE_CODES =
  "(?:bhd|chf|cny|dh|dhs|dzd|ils|inr|iqd|jod|jpy|kd|lbp|le|lyd|mad|nzd|omr|qar|rm|sar|sdg|sr|syp|tl|tnd|try)";
const NUMBER = "\\d+(?:[.,]\\d+)*";

const SIGN = `(?:${DOLLARS}?\\p{Sc}|l?e£)`;
const BEFORE = `(?:${SIGN}|${CODE_PATTERN}|${MORE_CODES})`;
/** Where a number starts, and where a word or a number would go on; 2-3'arib is no range. */
const START = "(?<![\\p{L}\\p{N}])";
const STOP = `(?![\\p{L}\\p{N}]|['’‘ʼ$]+[\\p{L}\\p{N}])`;

/** A number with separators and what is around it, as a pattern: 1,000, $2.5M, 10.5mins and 2.5sa3a. */
export const DECIMAL = `${START}${BEFORE}?\\d+(?:[.,]\\d+)+(?:${MEASURE_PATTERN}|[a-z]*)(?![\\p{L}\\p{N}])`;

/** Units that are not letters or digits alone: 5µg, 5kΩ and 3m². */
const MARKED = "(?:[µμ][a-z]{1,3}|[kmgµμ]?[ΩΩ]|(?:[kcmd]?m|ft|in|s)[²³])";
const ANY_UNIT = `(?:${MARKED}|${AMOUNT_PATTERN})`;
const PER = `[/·](?:${MARKED}|${RATE_PATTERN})`;
const PART = `${SIGN}?${NUMBER}${ANY_UNIT}?`;

/** An amount that a word pattern would take apart, as a pattern. */
export const MEASUREMENT =
  `${START}(?:` +
  [
    // Ranges and areas: 2-3m, $5-$7k, 2-3$/kg and 3×5m.
    `${PART}(?:[-–×x]${PART})+\\p{Sc}?(?:${PER})*`,
    // Rates: 5km/h, 5mg/kg/day, $5/month and EGP25/kg.
    `${BEFORE}${NUMBER}${ANY_UNIT}?(?:${PER})+`,
    `${NUMBER}(?:${ANY_UNIT}\\p{Sc}?|\\p{Sc})(?:${PER})+`,
    // Prices, where the 3m of €3m is no word.
    `${SIGN}${NUMBER}${SCALE_PATTERN}?`,
    `${NUMBER}${SCALE_PATTERN}?\\p{Sc}`,
    `${NUMBER} ?(?:[°º] ?[cfk]|${MARKED})`,
  ].join("|") +
  `)${STOP}`;

const AMOUNT = new RegExp(
  [
    // 0 and 1 stand for no letter.
    "^(?=.*\\p{L}).*[01]",
    // What running text keeps whole: 3x5cm, 2x8B and 5cmx7cm.
    `^${MEASUREMENT}$`,
    // Lengths of several parts: x2, 5ft2in and 2h45m.
    "^x\\d+$",
    "^\\d+(?:ft|feet)\\d+(?:in|inch|inches)?$|^\\d+h\\d+m$|^\\d+m\\d+s$",
    // $ is the letter ش in $3r (شعر).
    `^\\$\\d(?:${SCALE_PATTERN}$|\\d+[a-z]*$)|^\\d+${SCALE_PATTERN}?\\$$`,
    `^${DOLLARS}\\$\\d+${SCALE_PATTERN}?$`,
    `^(?:${CODE_PATTERN}\\d+|${MORE_CODES}\\d{2,})${SCALE_PATTERN}?$`,
  ].join("|"),
  "iu",
);
/** SAR7 is a price, but sar7 the word صرح. */
const CAPITAL_CODE = new RegExp(`^${MORE_CODES.toUpperCase()}\\d+(?:[kmbKMB]|bn|BN)?$`, "u");

/** One digit and letters. */
const SINGLE = /^\d(\p{L}[\p{L}\d]*)$/u;
/** Common words in capitals that are symbols too: أن, عن, أمه and عمه. */
const SHOUTED: ReadonlySet<string> = new Set(["2N", "3N", "2MH", "3MH"]);
/** 3AM, 3D and 3mL are written as units are. */
const isVowelless = (word: string): boolean =>
  /^\d\p{L}\p{Ll}*$/u.test(word) && word !== word.toUpperCase() && VOWELLESS.has(word.toLowerCase());

/** Two or more digits and the word after them. */
const COUNTED = /^(\d{2,})(\p{L}.*)$/su;
/** What makes two digits before it a number. */
const isCountable = (word: string): boolean =>
  /^\p{L}$/u.test(word) || UNITS.has(word.toLowerCase()) || MEASURES.has(word.toLowerCase()) || isSymbol(word);
/** A currency or the like in capitals, as in 27MAD; 27mad is أحمد, and 77ABIBI a word. */
const CODE = /^\p{Lu}{2,3}$/u;
/** A letter normalising would drop, leaving the digits of 27جنيه as letters; ʼ is an apostrophe. */
const FOREIGN = /(?![\p{Script=Latin}ʼ])\p{L}/u;

/**
 * What the digits of `word` are: a number, as in 100USD and 10am, letters, as in
 * 7abibi, or either, as in 27med (أحمد), 77offers and 2kl (أكل), which only a lexicon can tell.
 */
export function digitsOf(word: string): "number" | "letters" | "unsure" {
  if (!/\p{L}/u.test(word) || !/\d/.test(word)) return "letters";
  if (AMOUNT.test(word) || CAPITAL_CODE.test(word) || FOREIGN.test(word.slice(word.search(/\d/)))) return "number";
  const unit = SINGLE.exec(word)?.[1];
  if (unit) {
    // 3D and 5N; in small letters 3d is عد.
    if (isSymbol(unit) || /^[BD]$/.test(unit)) return SHOUTED.has(word) ? "letters" : "number";
    if (UNITS.has(unit.toLowerCase())) return isVowelless(word) ? "letters" : "number";
    return RARE_UNITS.has(unit.toLowerCase()) ? "unsure" : "letters";
  }
  const counted = COUNTED.exec(word);
  if (!counted) return "letters";
  const [, digits, rest] = counted;
  // A stretched letter is typed as three digits or more: 777abibi.
  const long = digits!.replace(/(\d)\1{2,}/g, "$1$1").length >= 3;
  return long || isCountable(rest!) || CODE.test(rest!) ? "number" : "unsure";
}

/*
 * One digit and a word at the end of a decimal; shorter letters are mostly units. The
 * token is a number from its start, as @ali.7abibi and x.com/v1.7abibi are not split.
 */
const LOOSE = /^\d+(?:[.,]\d+)*[.,](\d([a-z]{4,}))$/i;

/** The `7abibi` of `1.7abibi`, where a decimal might be a list number and a word. */
export function looseDecimal(token: string): string | undefined {
  const [, word, letters] = LOOSE.exec(token) ?? [];
  return word && !isCountable(letters!) && !RARE_UNITS.has(letters!.toLowerCase()) ? word : undefined;
}
