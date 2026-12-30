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

/** Lengths, areas, volumes and weights. */
const SIZES =
  "[kcm]?m[23] acres? areas? cc cl feet ft gal gms? gr grams? in inch(?:es)? kilo kilograms? " +
  "lb lit lit(?:er|re)s? ltr ml mms nm oz pts? tbsp tonnes? tons? tsp yd";
/** Power, data, physics and page units; ma is milliamps. */
const SCIENCE =
  "amps? atm bar bit cal cd db degrees? dpi em hp iu kv lm ma mah mcg mol mwh ppi psi rad rem " +
  "ug vh volts? watts? wh";
const TIME =
  "am apr april aug dec feb jan july? june? mar march may min minutes? mos? ms nov oct sec " +
  "seconds? sept? wks? yo yrs?";
/** Codes and names; le is the Egyptian pound, kr a krona or krone. */
const CURRENCIES =
  "bd btc cents? dh dkk dollars? eth euros? huf idr ils iqd kd kr ld le myr nok omr pounds? " +
  "qr quid ron rub sek sr syp thb try uah won yen yer yuan zar";
/** How many, and of what. */
const COUNTS =
  "billion bn caps? crore doz kids lakhs? men mil million mn pcs? pct percent pkts? pp tabs? " + "trillion women";
/** Ordinal endings and the English that follows a count, as in 25odd and 33more. */
const SHORT_WORDS = "all and ish less more nd odd off or rd st th to tv up";
/** Arabizi counted after a number: a year, a day, a pound, a thousand, an hour, a minute. */
const ARABIC = "alf ayam da2ay2 da2i2a de2i2a geneeh geneh gneh marra milli sa3a sa3at sana yom youm";

/** Units that two digits are enough for, or a decimal: these also read as words. */
const MEASURE = `(?:${[SIZES, SCIENCE, TIME, CURRENCIES, COUNTS, SHORT_WORDS, ARABIC]
  .flatMap((group) => group.split(" "))
  .join("|")})`;

/** A number with separators and what follows it, as a pattern: 1,000, 10.5mins and 2.5sa3a. */
export const DECIMAL = `(?<![\\p{L}\\p{N}])\\d+(?:[.,]\\d+)+(?:${MEASURE}|[a-z]*)(?![\\p{L}\\p{N}])`;

const AMOUNT = new RegExp(
  [
    // 0 and 1 stand for no letter.
    "^(?=.*\\p{L}).*[01]",
    `^\\d${UNIT}$`,
    // $ is the letter ش in $3r (شعر).
    "^\\$\\d(?:[kmb]$|\\d+[a-z]*$)",
  ].join("|"),
  "iu",
);

/** Two or more digits and the word after them. */
const COUNTED = /^(\d{2,})(\p{L}.*)$/su;
/** What makes two digits before it a number. */
const COUNTABLE = new RegExp(`^(?:\\p{L}|${UNIT}|${MEASURE})$`, "iu");
/** A currency or the like in capitals, as in 27MAD; 27mad is أحمد, and 77ABIBI a word. */
const CODE = /^\p{Lu}{2,3}$/u;
/** A letter normalising would drop, leaving the digits of 27جنيه as letters; ʼ is an apostrophe. */
const FOREIGN = /(?![\p{Script=Latin}ʼ])\p{L}/u;

/**
 * What the digits of `word` are: a number, as in 100USD and 10am, letters, as in
 * 7abibi, or either, as in 27med (أحمد) and 77offers, which only a lexicon can tell.
 */
export function digitsOf(word: string): "number" | "letters" | "unsure" {
  if (!/\p{L}/u.test(word) || !/\d/.test(word)) return "letters";
  if (AMOUNT.test(word) || FOREIGN.test(word.slice(word.search(/\d/)))) return "number";
  const counted = COUNTED.exec(word);
  if (!counted) return "letters";
  const [, digits, rest] = counted;
  // A stretched letter is typed as three digits or more: 777abibi.
  const long = digits!.replace(/(\d)\1{2,}/g, "$1$1").length >= 3;
  return long || COUNTABLE.test(rest!) || CODE.test(rest!) ? "number" : "unsure";
}

/*
 * One digit and a word at the end of a decimal; shorter letters are mostly units. The
 * token is a number from its start, as @ali.7abibi and x.com/v1.7abibi are not split.
 */
const LOOSE = /^\d+(?:[.,]\d+)*[.,](\d([a-z]{4,}))$/i;
const MEASURED = new RegExp(`^(?:${UNIT}|${MEASURE})$`, "i");

/** The `7abibi` of `1.7abibi`, where a decimal might be a list number and a word. */
export function looseDecimal(token: string): string | undefined {
  const [, word, letters] = LOOSE.exec(token) ?? [];
  return word && !MEASURED.test(letters!) ? word : undefined;
}
