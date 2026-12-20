/**
 * Modified from implementation in @RadLikeWhoa/Countable
 * @source https://github.com/RadLikeWhoa/Countable
 * @license MIT
 */

import { ICountResult } from "./types";

/**
 * Check if a character code is a CJK character
 */
const isCJKCharCode = (code: number): boolean => {
  // Common CJK ranges - fast path first
  if (
    (code >= 0x4e00 && code <= 0x9fff) || // CJK Unified Ideographs
    (code >= 0x3040 && code <= 0x30ff) || // Hiragana and Katakana
    (code >= 0xac00 && code <= 0xd7af) // Hangul Syllables
  ) {
    return true;
  }

  // Less common CJK ranges
  return (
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
  let words = 0;
  let sentences = 0;
  let paragraphs = 0;
  let inWord = false;
  let inSentence = false;
  let inParagraph = false;

  for (let i = 0; i < text.length; i++) {
    const code = text.codePointAt(i)!;
    if (code > 0xffff) i++;

    const asciiSpace = code === 32 || (code >= 9 && code <= 13);
    const unicodeSpace = ((code >= 0xa0 && code <= 0x3000) || code === 0xfeff) && /\s/.test(text[i]);
    if (asciiSpace || unicodeSpace) {
      if (includeWhitespace) characters++;
      if (code === 10 || code === 13) inParagraph = false;
      inWord = false;
      continue;
    }
    characters++;
    if (!inParagraph) {
      paragraphs++;
      inParagraph = true;
    }

    // Count the next sentence at its first character, not at each mark in a run like 「真的嗎？！」.
    const period = code === 46 && !/\d/.test(text[i + 1]);
    const westernEnding = period || code === 33 || code === 63 || code === 0x2026;
    const cjkEnding = code === 0x3002 || code === 0xff01 || code === 0xff1f;
    if (westernEnding || cjkEnding) {
      inSentence = false;
    } else if (!inSentence && !`"'”’」』)]}）】》〕〉］`.includes(text[i])) {
      sentences++;
      inSentence = true;
    }

    if (code >= 0x3000 && isCJKCharCode(code)) {
      words++;
      inWord = false;
    } else if (code >= 0x3000 && isCJKPunctuation(code)) {
      inWord = false;
    } else if (!inWord && !/['";:,.?¿\-!¡]/.test(text[i])) {
      words++;
      inWord = true;
    }
  }

  return {
    paragraphs,
    sentences,
    words,
    reading_time: Math.ceil(words / 275),
    speaking_time: Math.ceil(words / 180),
    characters,
  };
};
