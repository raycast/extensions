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

/** Lengths, areas, volumes and weights. */
const SIZES =
  "[kcmd]?m[23] [kcm]ms? acres? areas? cc cl dl feet foot ft2? gal gallons? gms? gr grams? ha hectares? " +
  "in in2 inch(?:es)? kgs? kilo kilos kilograms? lbs? lit lit(?:er|re)s? ltr met(?:er|re)s? mg mi miles? " +
  "mls? nm oz pts? sqft sqkm sqm tbsp tonnes? tons? tsp yards? yd";
/** Power, data, physics and page units; ma is milliamps. */
const SCIENCE =
  "[kmgt]b [kmg]?hz [kmg]bps amps? atm bar bits? bytes? cal cals calories cd db degrees? dpi em fps hp iu " +
  "k?pa kcal kj kmh kmph kph kv kwh? lm ma mah mcg mol mph mv mwh pp[im] psi px rpm ug vh volts? watts? wh";
const TIME =
  "am apr april aug days? dec feb hours? hrs? jan july? june? mar march may min mins minutes? mo " +
  "months? mos? ms nov oct pm sec seconds? secs sept? weeks? wks? years? yo yrs?";
/** Codes and names; le is the Egyptian pound, kr a krona or krone. */
const CURRENCIES =
  "aed aud bd bhd btc cad cents? chf cny dh dhs dkk dollars? dzd egp eth eur euros? gbp huf idr ils inr iqd " +
  "dinars? dirhams? jod jpy kd kr kwd lbp ld le liras? lyd myr nok nzd omr pounds? qar qr quid riyals? ron " +
  "rs rub rupees? sar sdg sek sr syp thb tl tnd try uah usd won yen yer yuan zar";
/** How many, and of what; also ordinals and the sizes of clothes. */
const COUNTS =
  "billion bn caps? crore cups? doz dozen items? kids lakhs? men mil million millions mln mn nights pages? " +
  "pcs? pct people percent persons pkts? points? pp st nd rd th tabs? thousand times trillion units? users " +
  "women x{1,3}l xs";
/** Arabizi counted after a number: a year, a day, a pound, an hour, a minute. */
const ARABIC = "ayam da2ay2 da2i2a de2i2a geneeh geneh gneh marra milli sa3a sa3at sana yom youm";
/** English that follows a count, as in 25odd and 33more, and what else is a word after one digit. */
const AFTER_TWO = "alf all and ish less more odd off or rad rem to tv up";

const oneOf = (...groups: string[]): string => `(?:${groups.flatMap((group) => group.split(" ")).join("|")})`;

/**
 * What makes even one digit before it a number, but for the words in VOWELLESS. Not b and d,
 * as 2b is أب and 8d قد far more often than billions and days.
 */
const UNIT = oneOf(SIZES, SCIENCE, TIME, CURRENCIES, COUNTS, ARABIC, "[cghklmpstvwx]");
/** Units that two digits are enough for, or a decimal: these also read as words. */
const MEASURE = oneOf(SIZES, SCIENCE, TIME, CURRENCIES, COUNTS, ARABIC, AFTER_TWO);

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
/** Codes written before a price; the first ones end no word, so one digit after them is enough. */
const CODES = "(?:usd|eur|gbp|egp|aed|kwd|cad|aud|rs)";
const MORE_CODES =
  "(?:bhd|chf|cny|dh|dhs|dzd|ils|inr|iqd|jod|jpy|kd|lbp|le|lyd|mad|nzd|omr|qar|rm|sar|sdg|sr|syp|tl|tnd|try)";
/** What follows the number of a price, as in $5bn and $5each. */
const SCALE = `(?:[kmbt]|bn|mn|mln|mil|millions?|billion|trillion|thousand|each|ea|${CODES})`;

const NUMBER = "\\d+(?:[.,]\\d+)*";

const SIGN = `(?:${DOLLARS}?\\p{Sc}|l?e£)`;
const BEFORE = `(?:${SIGN}|${CODES}|${MORE_CODES})`;
/** Where a number starts, and where a word or a number would go on; 2-3'arib is no range. */
const START = "(?<![\\p{L}\\p{N}])";
const STOP = `(?![\\p{L}\\p{N}]|['’‘ʼ$]+[\\p{L}\\p{N}])`;

/** A number with separators and what is around it, as a pattern: 1,000, $2.5M, 10.5mins and 2.5sa3a. */
export const DECIMAL = `${START}${BEFORE}?\\d+(?:[.,]\\d+)+(?:${MEASURE}|[a-z]*)(?![\\p{L}\\p{N}])`;

/** Units that are not letters or digits alone: 5µg and 3m². */
const MARKED = "(?:[µμ][a-z]{1,3}|(?:[kcmd]?m|ft|in)[²³])";
const ANY_UNIT = `(?:${MARKED}|${UNIT}|[bd])`;
/** What a rate is counted by, as in $5/month and 5kg/m²; not Arabizi, as the yom of 20/yom is read. */
const PER = `/(?:${MARKED}|${oneOf(SIZES, SCIENCE, TIME, CURRENCIES, COUNTS)}|[a-z]|s2|nights?|person|users?|seat|unit|piece|kwh)`;
const PART = `${SIGN}?${NUMBER}(?:${SCALE}|${ANY_UNIT})?`;

/** An amount that a word pattern would take apart, as a pattern. */
export const MEASUREMENT =
  `${START}(?:` +
  [
    // Ranges and areas: 2-3m, $5-$7k, 2-3$/kg and 3×5m.
    `${PART}(?:[-–×x]${PART})+\\p{Sc}?(?:${PER})*`,
    // Rates: 5km/h, 5mg/kg/day, $5/month and EGP25/kg.
    `${BEFORE}${NUMBER}(?:${SCALE}|${ANY_UNIT})?(?:${PER})+`,
    `${NUMBER}(?:${ANY_UNIT}\\p{Sc}?|\\p{Sc})(?:${PER})+`,
    // Prices, where the 3m of €3m is no word.
    `${SIGN}${NUMBER}${SCALE}?`,
    `${NUMBER}${SCALE}?\\p{Sc}`,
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
    `^\\$\\d(?:${SCALE}$|\\d+[a-z]*$)|^\\d+${SCALE}?\\$$`,
    `^${DOLLARS}\\$\\d+${SCALE}?$`,
    `^(?:${CODES}\\d+|${MORE_CODES}\\d{2,})${SCALE}?$`,
  ].join("|"),
  "iu",
);
/** SAR7 is a price, but sar7 the word صرح. */
const CAPITAL_CODE = new RegExp(`^${MORE_CODES.toUpperCase()}\\d+(?:[kmbKMB]|bn|BN)?$`, "u");

const SINGLE = new RegExp(`^\\d${UNIT}$`, "iu");
const CAPITAL_LETTER = /^\d[BD]$/;
/** 3AM, 3D and 3mL are written as units are. */
const isVowelless = (word: string): boolean =>
  /^\d\p{L}\p{Ll}*$/u.test(word) && word !== word.toUpperCase() && VOWELLESS.has(word.toLowerCase());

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
  if (AMOUNT.test(word) || CAPITAL_CODE.test(word) || FOREIGN.test(word.slice(word.search(/\d/)))) return "number";
  if (CAPITAL_LETTER.test(word)) return "number";
  if (SINGLE.test(word)) return isVowelless(word) ? "letters" : "number";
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
