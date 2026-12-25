import * as cc from "change-case";
import { titleCase } from "title-case";
import { joinLines, splitLinesPreserveEmpty } from "../types";

const graphemeSegmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });

const LATIN_REPLACEMENTS: Record<string, string> = {
  ł: "l",
  Ł: "L",
  đ: "d",
  Đ: "D",
  ø: "o",
  Ø: "O",
  ß: "ss",
  æ: "ae",
  Æ: "AE",
  œ: "oe",
  Œ: "OE",
};

function latinizeText(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[łŁđĐøØßæÆœŒ]/g, (ch) => LATIN_REPLACEMENTS[ch] ?? ch);
}

function slugifyText(input: string): string {
  return latinizeText(input)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function reverseGraphemes(input: string): string {
  const segments: string[] = [];
  for (const { segment } of graphemeSegmenter.segment(input)) {
    segments.push(segment);
  }
  return segments.reverse().join("");
}

function toSpongeCase(input: string): string {
  let result = "";
  for (const ch of input) {
    result += Math.random() >= 0.5 ? ch.toLocaleUpperCase() : ch.toLocaleLowerCase();
  }
  return result;
}

function toSwapCase(input: string): string {
  let result = "";
  for (const ch of input) {
    const lower = ch.toLocaleLowerCase();
    result += ch === lower ? ch.toLocaleUpperCase() : lower;
  }
  return result;
}

function splitWords(input: string): string[] {
  return input
    .replace(/(\p{Ll}|\p{Lo}|\p{N})(\p{Lu}|\p{Lt})/gu, "$1\0$2")
    .replace(/(\p{Lu}|\p{Lt})((?:\p{Lu}|\p{Lt})(?:\p{Ll}|\p{Lo}))/gu, "$1\0$2")
    .replace(/[^\p{L}\d]+/giu, "\0")
    .split("\0")
    .filter(Boolean);
}

function splitWordsPreservePunctuation(input: string): string[] {
  return input
    .replace(/(\p{Ll}|\p{Lo}|\p{N})(\p{Lu}|\p{Lt})/gu, "$1\0$2")
    .replace(/(\p{Lu}|\p{Lt})((?:\p{Lu}|\p{Lt})(?:\p{Ll}|\p{Lo}))/gu, "$1\0$2")
    .replace(/[^\p{L}\p{P}\d]+/giu, "\0")
    .split("\0")
    .filter(Boolean);
}

const CHANGE_CASE_OPTIONS: cc.Options = {
  split: splitWords,
};

const PRESERVE_PUNCTUATIONS_CHANGE_CASE_OPTIONS: cc.Options = {
  split: splitWordsPreservePunctuation,
};

export type CaseTransformType =
  | "camelCase"
  | "pascalCase"
  | "snakeCase"
  | "dashCase"
  | "constantCase"
  | "dotCase"
  | "titleCase"
  | "sentenceCase"
  | "spongeCase"
  | "swapCase"
  | "separateWithSpaces"
  | "separateWithForwardSlashes"
  | "separateWithBackslashes";

export function changeCaseLines(input: string, type: CaseTransformType): string {
  return joinLines(
    splitLinesPreserveEmpty(input).map((line) => {
      switch (type) {
        case "camelCase":
          return cc.camelCase(line, CHANGE_CASE_OPTIONS);
        case "pascalCase":
          return cc.pascalCase(line, CHANGE_CASE_OPTIONS);
        case "snakeCase":
          return cc.snakeCase(line, CHANGE_CASE_OPTIONS);
        case "dashCase":
          return cc.kebabCase(line, CHANGE_CASE_OPTIONS);
        case "constantCase":
          return cc.constantCase(line, CHANGE_CASE_OPTIONS);
        case "dotCase":
          return cc.dotCase(line, CHANGE_CASE_OPTIONS);
        case "titleCase":
          return titleCase(line);
        case "sentenceCase":
          return cc.sentenceCase(line, PRESERVE_PUNCTUATIONS_CHANGE_CASE_OPTIONS);
        case "spongeCase":
          return toSpongeCase(line);
        case "swapCase":
          return toSwapCase(line);
        case "separateWithSpaces":
          return splitWords(line).join(" ");
        case "separateWithForwardSlashes":
          return splitWords(line).join("/");
        case "separateWithBackslashes":
          return splitWords(line).join("\\");
      }
    }),
  );
}

export type TextTransformType =
  "removeWhitespace" | "reverse" | "jsonString" | "latinize" | "slugify" | "nfc" | "nfd" | "nfkc" | "nfkd";

export function transformTextLines(input: string, type: TextTransformType): string {
  return joinLines(
    splitLinesPreserveEmpty(input).map((line) => {
      switch (type) {
        case "removeWhitespace":
          return line.replace(/\s/g, "");
        case "reverse":
          return reverseGraphemes(line);
        case "jsonString":
          return JSON.stringify(line);
        case "latinize":
          return latinizeText(line);
        case "slugify":
          return slugifyText(line);
        case "nfc":
          return line.normalize("NFC");
        case "nfd":
          return line.normalize("NFD");
        case "nfkc":
          return line.normalize("NFKC");
        case "nfkd":
          return line.normalize("NFKD");
      }
    }),
  );
}
