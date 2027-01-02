/* Running text: which parts are Arabizi words, and Arabic punctuation. */
import { DECIMAL, looseDecimal, MEASUREMENT } from "./normalize.ts";

const END = `[^\\s.,;:!?'"’)\\]]`;
// Bounded, so that a long run of dots is not searched again from each of its letters.
const LABEL = `[a-z0-9-]{1,63}`;
/** A label that is not a number: 3.5/kilo is no address. */
const NAME = `[a-z][a-z0-9-]{0,62}`;
const HOST = `(?:${LABEL}\\.){1,8}`;
const PORT = `(?::\\d+)?`;
/** A second ending is a country, as in co.uk. */
const DOMAIN_ENDS = `(?:(?:com|net|org|co|edu|gov)\\.[a-z]{2}|com|net|org|io|eg|sa|ae|co|me|app|dev|edu|gov)`;

const KEPT = [
  `(?:[a-z][a-z0-9+.-]{0,30}://|www\\.)\\S*${END}`,
  `[\\w.+-]{1,64}@[\\w-]{1,63}(?:\\.[\\w-]{1,63}){1,8}`,
  // Without a scheme: any dotted name before a slash, or a domain with a known ending.
  `${HOST}${NAME}${PORT}/(?:\\S*${END})?`,
  `${HOST}${DOMAIN_ENDS}(?![a-z0-9])${PORT}(?:[?#]\\S*${END})?`,
  `(?:\\d{1,3}\\.){3}\\d{1,3}${PORT}/(?:\\S*${END})?`,
  `[@#](?:[\\p{L}\\p{N}_.]*[\\p{L}\\p{N}_])?`,
  MEASUREMENT,
  DECIMAL,
].join("|");

// A quote before a measurement is not part of it: '5km/h'.
const WORD = `(?!['’‘ʼ]+${MEASUREMENT})[\\p{Script=Latin}\\u0300-\\u036f0-9'’‘ʼ$]+`;

const TOKEN = new RegExp(`(${KEPT})|(${WORD})|([,;?])`, "giu");
const PUNCTUATION: Record<string, string> = { ",": "،", ";": "؛", "?": "؟" };

/** The longest word the engine reads whole. */
const MAX_WORD = 40;

const ARTICLE = "ال";
/** fel, bel, lel, wel as typed, and the readings of them that wait for a noun. */
const LATIN_PREPOSITION = /^[fblw][ei]l$/i;
const PREPOSITIONS: ReadonlySet<string> = new Set(["في ال", "فال", "بال", "لل", "وال"]);
/** No l in the first sounds: the Latin did not type an ال. */
const NO_LATIN_L = /^(?![aeiou2']*l)/i;
const LATIN_ARTICLE = /^(?:el|al|il|ell)$/i;
/** A word that starts with its own article, assimilated (essa3a) or not. */
const OWN_ARTICLE = /^(?:el|al|il|[eai]([b-df-hj-np-tv-z3-9])\1)/i;
const ARABIC_LETTER = /^[\u0621-\u064A\u0671]/;
/** A word that is in Arabic already, after the spaces before it. */
const ARABIC_NEXT = /^ +([\u0621-\u064A\u0671][\p{Script=Arabic}\p{M}]*)(?![\p{L}\p{M}\p{N}'’‘ʼ$])/u;

/** How common an Arabic word is; 0 for one that is not known. */
export type Frequency = (word: string) => number;

/** A word of a sentence: what was typed and what is written for it. */
export interface JoinWord {
  latin: string;
  arabic: string;
}

/**
 * The word with its article. التزام has ال among its own letters and takes another;
 * الباب (elbab) does not, and neither does a name that came with its ال (mansoura,
 * luxor).
 */
function withArticle({ latin, arabic }: JoinWord, frequency: Frequency): string {
  // Without vowel marks and the punctuation after it; the marked alef of اَلْبيت is a plain one.
  const plain = /^[\u0621-\u064A]*/.exec(arabic.replace(/[\u064B-\u0652\u0670]/g, "").replace(/^ٱ/, "ا"))![0];
  if (!plain.startsWith(ARTICLE)) return ARTICLE + arabic;
  const rest = frequency(plain.slice(ARTICLE.length));
  const articled = frequency(ARTICLE + plain);
  // التهاب has no article, as الالتهاب is the more common word, but الباب has.
  let own: boolean;
  if (!/\p{Script=Latin}/u.test(latin)) {
    own = articled === 0 || rest > articled;
  } else {
    own = NO_LATIN_L.test(latin) || ((OWN_ARTICLE.test(latin) || /^l/i.test(latin)) && rest > articled);
  }
  // Behind a preposition the alef is silent, so it has no mark.
  return own ? arabic.replace(/^ا[\u064B-\u0652]+/, "ا") : ARTICLE + arabic;
}

const isPreposition = ({ latin, arabic }: JoinWord): boolean =>
  LATIN_PREPOSITION.test(latin) && PREPOSITIONS.has(arabic);

/** A bracket, quote, comma or anything else around a word; ʼ counts as an apostrophe. */
const MARK = /^(?:ʼ|[^\p{L}\p{M}\p{N}])$/u;

/** A word apart from the punctuation before and after it. */
function bare(text: string): { lead: string; core: string; trail: string } {
  let from = 0;
  let to = text.length;
  while (from < to && MARK.test(text[from]!)) from++;
  while (to > from && MARK.test(text[to - 1]!)) to--;
  return { lead: text.slice(0, from), core: text.slice(from, to), trail: text.slice(to) };
}

/**
 * Whether the word is written as part of the one after it: a standalone ال, or a
 * preposition typed with it, with no punctuation behind.
 */
export function waitsForNext({ latin, arabic }: JoinWord): boolean {
  const typed = bare(latin);
  const written = bare(arabic);
  if (typed.trail || written.trail) return false;
  return written.core === ARTICLE || isPreposition({ latin: typed.core, arabic: written.core });
}

/** A preposition written onto a noun that has its article. */
function onto(preposition: string, noun: string): string {
  // ل takes the alef of the article, and a third ل is not written.
  if (preposition === "لل") return `ل${noun.slice(1)}`.replace(/^للل/, "لل");
  return preposition.slice(0, -ARTICLE.length) + noun;
}

/**
 * Joins words with single spaces, writing a standalone ال, or a preposition typed
 * with it (fel, bel), as part of the word after it.
 */
export function joinArabic(words: readonly JoinWord[], frequency: Frequency): string {
  let text = "";
  let next: JoinWord | undefined;
  /** What `next` can follow: a noun, one that has its article by now, or nothing. */
  let takes: "noun" | "articled" | "none" = "none";
  for (const word of [...words].reverse()) {
    const { lead, core } = bare(word.arabic);
    const preposition = isPreposition({ latin: bare(word.latin).core, arabic: core });
    if (next && takes !== "none" && waitsForNext(word)) {
      const noun: string = takes === "articled" ? next.arabic : withArticle(next, frequency);
      next = { latin: next.latin, arabic: lead + (preposition ? onto(core, noun) : noun) };
      // Nothing comes before an opening mark.
      takes = preposition || lead ? "none" : "articled";
      continue;
    }
    if (next) text = ` ${next.arabic}${text}`;
    next = word;
    takes = !preposition && core !== ARTICLE && ARABIC_LETTER.test(word.arabic) ? "noun" : "none";
  }
  return (next?.arabic ?? "") + text;
}

interface Word {
  open: string;
  word: string;
  close: string;
  /** It has a letter, so it is not a number, and it is short enough to read. */
  convertible: boolean;
}

/** A word token and the quotes around it; `quoted` says that a quote is open. */
function parseWord(token: string, quoted: boolean): Word {
  const [, open, rest] = /^(['’‘ʼ]*)(.*)$/su.exec(token)!;
  let [, word, close] = /^(.*?)(['’‘ʼ]*)$/su.exec(rest!)!;
  // 3' 6' 7' 9' are letters, unless the apostrophe closes a quote.
  if (!open && !quoted && close && /[3679]$/.test(word!)) {
    word += close[0]!;
    close = close.slice(1);
  }
  const tooLong = word!.replace(/(.)\1{2,}/giu, "$1$1").length > MAX_WORD;
  const convertible = /\p{Script=Latin}/u.test(word!) && !tooLong;
  return { open: open!, word: word!, close: close!, convertible };
}

/**
 * The tokens of `text`. A decimal that is a list number and a known word, as in
 * 1.7abibi, is given as its parts: the number, then what follows it.
 */
function tokensOf(text: string, isWord: (latin: string) => boolean): RegExpExecArray[] {
  const scan = new RegExp(TOKEN);
  const tokens: RegExpExecArray[] = [];
  let match: RegExpExecArray | null;
  while ((match = scan.exec(text))) {
    const word = match[1] && looseDecimal(match[1]);
    if (word && isWord(word)) {
      // The number is kept, and the scan goes on from the separator behind it.
      match[0] = match[1] = match[0].slice(0, -word.length - 1);
      scan.lastIndex = match.index + match[0].length;
    }
    tokens.push(match);
  }
  return tokens;
}

/**
 * Replaces each Arabizi word by `convert(word)` and , ; ? by ، ؛ ؟; all else
 * stays. An el or al read as ال, and a fel or bel read with its ال, joins the word
 * after it.
 */
export function transliterateText(
  text: string,
  convert: (word: string) => string,
  frequency: Frequency = () => 0,
  isWord: (latin: string) => boolean = () => false,
): string {
  const tokens = tokensOf(text, isWord);
  let result = "";
  let end = 0;
  let quoted = false;
  /** Articles and prepositions that wait for the word after them. */
  let waiting: JoinWord[] = [];
  tokens.forEach((match, i) => {
    const [token, kept, raw] = match;
    const between = text.slice(end, match.index);
    end = match.index + token.length;
    // The spaces between a waiting word and the next go.
    if (!waiting.length) result += between;
    if (between.includes("\n")) quoted = false;
    if (raw === undefined) {
      result += kept ?? PUNCTUATION[token]!;
      return;
    }
    const { open, word, close, convertible } = parseWord(raw, quoted);
    if (word && close) quoted = false;
    else if (word && open) quoted = true;
    const converted = convertible ? convert(word) : word;

    const next = tokens[i + 1];
    const written = { latin: word, arabic: converted };
    const joinsTo = (after: Word): boolean => {
      if (!after.convertible) return false;
      const arabic = convert(after.word);
      return ARABIC_LETTER.test(arabic) && !isPreposition({ latin: after.word, arabic });
    };
    const joins =
      waitsForNext(written) &&
      (converted !== ARTICLE || LATIN_ARTICLE.test(word)) &&
      !close &&
      next?.[2] !== undefined &&
      /^ +$/.test(text.slice(end, next.index)) &&
      !/^['’‘ʼ]/.test(next[2]) &&
      joinsTo(parseWord(next[2], quoted));
    if (joins) {
      result += open;
      waiting.push(written);
      return;
    }
    const words = [...waiting, written];
    const arabic = waitsForNext(written) && !close && ARABIC_NEXT.exec(text.slice(end));
    if (arabic) {
      words.push({ latin: "", arabic: arabic[1]! });
      end += arabic[0].length;
    }
    result += open + joinArabic(words, frequency) + close;
    waiting = [];
  });
  return result + text.slice(end);
}
