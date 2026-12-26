/**
 * Modified from implementation in @RadLikeWhoa/Countable
 * @source https://github.com/RadLikeWhoa/Countable
 * @license MIT
 */

import { ICountResult } from "./types";

// Chinese speeds are characters per minute. Silent: Brysbaert 2019, 260 words at 1.5 characters each.
// Aloud: IReST 2012.
const READING_SPEED = { cjk: 390, other: 275 };
const SPEAKING_SPEED = { cjk: 255, other: 180 };

// Punctuation and invisible characters such as zero-width spaces are never words.
// Signs that can stand for a word, as in "R & D", are.
// ⋯ is the ellipsis typed by some Chinese keyboards, but Unicode classes it as a math symbol.
const PUNCTUATION = /(?![#%&*@\\_])[\p{P}\p{Cf}⋯]/u;

/**
 * Check if a character code is a CJK character
 */
const isCJKCharCode = (code: number): boolean => {
  // Common CJK ranges - fast path first
  if (
    (code >= 0x4e00 && code <= 0x9fff) || // CJK Unified Ideographs
    (code >= 0x3040 && code <= 0x30ff && code !== 0x30fb) || // Hiragana and Katakana, without the middle dot ・
    (code >= 0xac00 && code <= 0xd7af) // Hangul Syllables
  ) {
    return true;
  }

  // Less common CJK ranges
  return (
    code === 0x3005 || // 々
    code === 0x3007 || // 〇
    (code >= 0x3400 && code <= 0x4dbf) || // Extension A
    (code >= 0xf900 && code <= 0xfaff) || // Compatibility Ideographs
    (code >= 0x20000 && code <= 0x2a6df) || // Extension B
    (code >= 0x2a700 && code <= 0x2b73f) || // Extension C
    (code >= 0x2b740 && code <= 0x2b81f) || // Extension D
    (code >= 0x2b820 && code <= 0x2ceaf) || // Extension E
    (code >= 0x2ceb0 && code <= 0x2ebef) // Extension F
  );
};

/**
 * Check if a character code is a CJK punctuation
 */
const isCJKPunctuation = (code: number): boolean => {
  return (
    (code >= 0x3000 && code <= 0x303f) || // CJK Symbols and Punctuation
    (code >= 0xff01 && code <= 0xff0f) || // Fullwidth punctuation (！＂＃＄％＆＇（）＊＋，－．／)
    (code >= 0xff1a && code <= 0xff20) || // Fullwidth punctuation (：；＜＝＞？＠)
    (code >= 0xff3b && code <= 0xff40) || // Fullwidth punctuation (［＼］＾＿｀)
    (code >= 0xff5b && code <= 0xff65) || // Fullwidth punctuation (｛｜｝～)
    (code >= 0xfe30 && code <= 0xfe4f) // CJK Compatibility Forms
  );
};

/**
 * Adapted work from
 * Most of the performance improvements are based on the works of @epmatsw.
 * @source <http://goo.gl/SWOLB>
 */
export const count = (text: string, includeWhitespace: boolean): ICountResult => {
  let characters = 0;
  let cjkWords = 0;
  let otherWords = 0;
  let sentences = 0;
  let paragraphs = 0;
  let inWord = false;
  let inSentence = false;
  let inParagraph = false;
  let paragraphStart = 0;

  for (let i = 0; i < text.length; i++) {
    const code = text.codePointAt(i)!;
    if (code > 0xffff) i++;

    const asciiSpace = code === 32 || (code >= 9 && code <= 13);
    const unicodeSpace = ((code >= 0xa0 && code <= 0x3000) || code === 0xfeff) && /\s/.test(text[i]);
    if (asciiSpace || unicodeSpace) {
      if (includeWhitespace) characters++;
      if (code === 10 || code === 13) {
        inParagraph = false;
        inSentence = false;
      }
      inWord = false;
      continue;
    }
    characters++;
    if (!inParagraph) {
      paragraphs++;
      inParagraph = true;
      paragraphStart = i;
    }

    const cjk = code >= 0x3000 && isCJKCharCode(code);
    const cjkPunctuation = code >= 0x3000 && !cjk && isCJKPunctuation(code);
    const punctuation = cjkPunctuation || (!cjk && PUNCTUATION.test(text[i]));

    // Count the next sentence at its first character, not at each mark in a run like 「真的嗎？！」.
    // The period in a list marker such as "1. " does not end a sentence.
    const period =
      code === 46 &&
      !/\d/.test(text[i + 1]) &&
      !(i - paragraphStart <= 3 && /^\d+$/.test(text.slice(paragraphStart, i)));
    // An ellipsis ends a sentence only before a space, also with a closing quote between them.
    // It does not in 我想……算了。
    const ellipsis = code === 0x2026 && /^[^\P{P}…]*\s/u.test(text.slice(i + 1));
    const westernEnding = period || ellipsis || code === 33 || code === 63;
    const cjkEnding = code === 0x3002 || code === 0xff01 || code === 0xff1f;
    if (westernEnding || cjkEnding) {
      inSentence = false;
    } else if (!inSentence && !punctuation) {
      sentences++;
      inSentence = true;
    }

    if (cjk) {
      cjkWords++;
      inWord = false;
    } else if (cjkPunctuation) {
      inWord = false;
    } else if (!inWord && !punctuation) {
      otherWords++;
      inWord = true;
    }
  }

  return {
    paragraphs,
    sentences,
    words: cjkWords + otherWords,
    reading_time: Math.ceil(cjkWords / READING_SPEED.cjk + otherWords / READING_SPEED.other),
    speaking_time: Math.ceil(cjkWords / SPEAKING_SPEED.cjk + otherWords / SPEAKING_SPEED.other),
    characters,
  };
};
