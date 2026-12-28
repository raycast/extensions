import type { ICountResult } from "./types";

const graphemeSegmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const wordSegmenter = new Intl.Segmenter(undefined, { granularity: "word" });
const sentenceSegmenter = new Intl.Segmenter(undefined, { granularity: "sentence" });

// Time estimates use characters per minute for CJK scripts and words per minute elsewhere.
// Chinese reading speed: Brysbaert 2019, 260 words at 1.5 characters each. Aloud: IReST 2012.
const READING_SPEED = { cjk: 390, other: 275 };
const SPEAKING_SPEED = { cjk: 255, other: 180 };
const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}ー]/u;

export const count = (text: string, includeWhitespace: boolean): ICountResult => {
  let characters = 0;
  let letters = 0;
  let cjkCharacters = 0;
  for (const { segment } of graphemeSegmenter.segment(text)) {
    if (includeWhitespace || segment.trim()) characters++;
    if (CJK.test(segment)) cjkCharacters++;
    if (/\p{Letter}/u.test(segment)) letters++;
  }

  let words = 0;
  let otherWords = 0;
  for (const { segment, isWordLike } of wordSegmenter.segment(text)) {
    if (!isWordLike) continue;
    words++;
    if (!CJK.test(segment)) otherWords++;
  }

  let paragraphs = 0;
  let sentences = 0;
  for (const line of text.split(/[\r\n]+/)) {
    const paragraph = line.trim();
    if (!paragraph) continue;
    paragraphs++;

    // Ignore numbered list markers and treat an ellipsis before whitespace as a sentence ending.
    const content = paragraph.replace(/^\d{1,3}\.\s+/, "").replace(/…(?=[\p{Pe}\p{Pf}"']*\s)/gu, "!");
    for (const { segment } of sentenceSegmenter.segment(content)) {
      if (/[^\s\p{P}\p{Cf}⋯]/u.test(segment)) sentences++;
    }
  }

  return {
    paragraphs,
    sentences,
    words,
    reading_time: Math.ceil(cjkCharacters / READING_SPEED.cjk + otherWords / READING_SPEED.other),
    speaking_time: Math.ceil(cjkCharacters / SPEAKING_SPEED.cjk + otherWords / SPEAKING_SPEED.other),
    characters,
    letters,
  };
};
