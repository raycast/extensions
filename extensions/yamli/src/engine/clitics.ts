/* Words written as one with the stem. Each group occurs at most once, in this order. */

export type Affix = readonly [latin: string, arabic: string];

export const CLITIC_COST = 0.7;
/** The conjunction and the article are on every other word. */
export const COMMON_CLITIC_COST = 0.5;
/** يا is mostly written apart, so joined it is less likely than a word starting with y. */
export const VOCATIVE_CLITIC_COST = 1.3;
/** A suffix is one more guess than a prefix: many endings are just the stem's own. */
export const SUFFIX_COST = 0.9;
/** Once for a word with any clitic, so a whole word wins over a split of it. */
export const SPLIT_COST = 0.4;
/** A split word counts for this share of its stem's zipf, taken up to the cap. */
export const STEM_WEIGHT = 0.8;
export const STEM_ZIPF_CAP = 5.5;
/** Added to a final sh/ch that no negation prefix announced. */
export const LONE_NEGATION_COST = 0.8;

function group(...entries: [latins: string, arabic: string][]): Affix[] {
  return entries.flatMap(([latins, arabic]) => latins.split(" ").map((latin): Affix => [latin, arabic]));
}

export const PREFIXES: readonly (readonly Affix[])[] = [
  group(["w we wa wi u", "و"], ["f fa fe", "ف"]), // conjunction
  group(["ya", "يا"]), // vocative
  group(["m ma", "ما"], ["m ma", "م"]), // negation
  group(["h ha 7a", "ه"], ["h ha 7a", "ح"]), // future
  group(["b bi be ba", "ب"], ["l le li la", "ل"], ["k ka", "ك"], ["3a", "ع"]), // preposition
  group(["el al il l", "ال"]), // article
];

export const CONJUNCTION_GROUP = 0;
export const VOCATIVE_GROUP = 1;
export const NEGATION_GROUP = 2;
export const ARTICLE_GROUP = 5;

/** The article's vowel alone, its l assimilated to the consonant after it. */
export const ASSIMILATED_ARTICLE: ReadonlySet<string> = new Set(["e", "a"]);

const SUN = /^(?:[tdrzsnl]|sh|9|6)/;

/** Whether `rest`, what follows the article's vowel, takes an assimilated l. */
export function assimilates(rest: string): boolean {
  return SUN.test(rest) || (rest.length > 1 && rest[0] === rest[1] && !"aeiouy".includes(rest[0]!));
}

export const SUFFIXES: readonly (readonly Affix[])[] = [
  group(
    // object and possessive
    ["ha a", "ها"],
    ["k ak ek ik", "ك"],
    ["ny ni", "ني"],
    ["na", "نا"],
    ["hom hum", "هم"],
    ["ko kom kum", "كو"],
    ["ko kom kum", "كم"],
    ["o oh u", "ه"],
    ["y i", "ي"],
  ),
  group(
    // dative
    ["ly li", "لي"],
    ["lo", "له"],
    ["lak lik", "لك"],
    ["lha", "لها"],
    ["lna", "لنا"],
    ["lhom", "لهم"],
  ),
  group(["sh ch", "ش"]), // negation
];

export const NEGATION_SUFFIX_GROUP = 2;
