/* Running text: which parts are Arabizi words, and Arabic punctuation. */
import { DECIMAL } from "./normalize.ts";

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
  DECIMAL,
].join("|");

const WORD = `[\\p{Script=Latin}\\u0300-\\u036f0-9'’‘ʼ$]+`;

const TOKEN = new RegExp(`(${KEPT})|(${WORD})|([,;?])`, "giu");
const PUNCTUATION: Record<string, string> = { ",": "،", ";": "؛", "?": "؟" };

/** The longest word the engine reads whole. */
const MAX_WORD = 40;

const ARTICLE = "ال";
const LATIN_ARTICLE = /^(?:el|al|il|ell)$/i;
/** A word that starts with its own article, assimilated (essa3a) or not. */
const OWN_ARTICLE = /^(?:el|al|il|[eai]([b-df-hj-np-tv-z3-9])\1)/i;
const ARABIC_LETTER = /^[\u0621-\u064A]/;

/** A word of a sentence: what was typed and what is written for it. */
export interface JoinWord {
  latin: string;
  arabic: string;
}

/**
 * The word with a standalone ال before it. التزام has ال among its own letters and
 * takes another; الباب (elbab) does not. `isWord` tells whether what follows a word's
 * ال is a word by itself.
 */
function withArticle({ latin, arabic }: JoinWord, isWord: (word: string) => boolean): string {
  const own =
    arabic.startsWith(ARTICLE) &&
    OWN_ARTICLE.test(latin) &&
    // Without the punctuation after it.
    isWord(/^[\u0621-\u064A]*/.exec(arabic.slice(ARTICLE.length))![0]);
  return own ? arabic : ARTICLE + arabic;
}

/** Joins words with single spaces, writing a standalone ال as part of the word after it. */
export function joinArabic(words: readonly JoinWord[], isWord: (word: string) => boolean): string {
  let text = "";
  let next: JoinWord | undefined;
  for (const word of [...words].reverse()) {
    if (word.arabic === ARTICLE && next && ARABIC_LETTER.test(next.arabic)) {
      next = { latin: word.latin + next.latin, arabic: withArticle(next, isWord) };
      continue;
    }
    if (next) text = ` ${next.arabic}${text}`;
    next = word;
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
 * Replaces each Arabizi word by `convert(word)` and , ; ? by ، ؛ ؟; all else
 * stays. An el or al read as ال joins the word after it. `isWord` tells whether
 * what follows a word's ال is a word by itself.
 */
export function transliterateText(
  text: string,
  convert: (word: string) => string,
  isWord: (word: string) => boolean = () => false,
): string {
  const tokens = [...text.matchAll(TOKEN)];
  let result = "";
  let end = 0;
  let quoted = false;
  /** An article waits for the word after it. */
  let article = false;
  tokens.forEach((match, i) => {
    const [token, kept, raw] = match;
    const between = text.slice(end, match.index);
    end = match.index + token.length;
    // The spaces between an article and its word go.
    if (!article) result += between;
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
    const joinsTo = (after: Word): boolean => after.convertible && ARABIC_LETTER.test(convert(after.word));
    const joins =
      converted === ARTICLE &&
      LATIN_ARTICLE.test(word) &&
      !close &&
      next?.[2] !== undefined &&
      /^ +$/.test(text.slice(end, next.index)) &&
      !/^['’‘ʼ]/.test(next[2]) &&
      joinsTo(parseWord(next[2], quoted));
    if (joins) {
      result += open;
      article = true;
      return;
    }
    const written = { latin: word, arabic: converted };
    result += open + (article ? withArticle(written, isWord) : converted) + close;
    article = false;
  });
  return result + text.slice(end);
}
