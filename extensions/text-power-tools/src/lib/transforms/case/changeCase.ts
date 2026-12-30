import {
  Options,
  camelCase,
  constantCase,
  dotCase,
  kebabCase,
  pascalCase,
  pascalSnakeCase,
  sentenceCase,
  snakeCase,
} from "change-case";
import { titleCase } from "title-case";
import { joinLines, splitLinesPreserveEmpty } from "../../types";
import { parseDictionaryTerms, splitWords, splitWordsPreservePunctuation, splitWordsWithDictionary } from "./shared";

const DEFAULT_ACRONYMS = [
  "API",
  "URL",
  "HTTP",
  "HTTPS",
  "ID",
  "JSON",
  "SQL",
  "HTML",
  "CSS",
  "XML",
  "CLI",
  "SDK",
  "URI",
  "UUID",
  "OAuth2",
];

const CHANGE_CASE_OPTIONS: Options = {
  split: splitWords,
};

const PRESERVE_PUNCTUATIONS_CHANGE_CASE_OPTIONS: Options = {
  split: splitWordsPreservePunctuation,
};

function capitalizeWord(word: string): string {
  if (!word) {
    return "";
  }
  const chars = Array.from(word);
  return chars[0].toLocaleUpperCase() + chars.slice(1).join("").toLocaleLowerCase();
}

export interface ChangeCaseOptions {
  preserveAcronyms?: boolean;
  acronyms?: string;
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

export type CaseTransformType =
  | "camelCase"
  | "pascalCase"
  | "snakeCase"
  | "dashCase"
  | "kebabUpperCase"
  | "constantCase"
  | "dotCase"
  | "pascalSnakeCase"
  | "titleCase"
  | "sentenceCase"
  | "lowerCase"
  | "upperCase"
  | "spongeCase"
  | "swapCase"
  | "separateWithSpaces"
  | "separateWithForwardSlashes"
  | "separateWithBackslashes";

export function changeCaseLines(
  input: string,
  type: CaseTransformType,
  exceptions = "",
  options: ChangeCaseOptions = {},
): string {
  const keep = new Map(
    exceptions
      .split(",")
      .map((word) => word.trim())
      .filter(Boolean)
      .map((word) => [word.toLowerCase(), word]),
  );
  const preserveAcronyms = options.preserveAcronyms === true;
  const acronymList = preserveAcronyms ? parseDictionaryTerms(options.acronyms) : [];
  const effectiveAcronyms = preserveAcronyms ? (acronymList.length > 0 ? acronymList : DEFAULT_ACRONYMS) : [];
  const acronymMap = new Map(effectiveAcronyms.map((word) => [word.toLowerCase(), word]));
  const splitWithAcronyms = (line: string): string[] =>
    splitWordsWithDictionary(line, /[^\p{L}\p{N}]+/gu, effectiveAcronyms);
  const acronymAwareOptions: Options = { split: splitWithAcronyms };
  const formatWord = (word: string): string => acronymMap.get(word.toLowerCase()) ?? capitalizeWord(word);

  return joinLines(
    splitLinesPreserveEmpty(input).map((line) => {
      switch (type) {
        case "camelCase": {
          if (!preserveAcronyms) {
            return camelCase(line, CHANGE_CASE_OPTIONS);
          }
          const words = splitWithAcronyms(line);
          return words.map((word, idx) => (idx === 0 ? word.toLocaleLowerCase() : formatWord(word))).join("");
        }
        case "pascalCase": {
          if (!preserveAcronyms) {
            return pascalCase(line, CHANGE_CASE_OPTIONS);
          }
          return splitWithAcronyms(line).map(formatWord).join("");
        }
        case "snakeCase":
          return snakeCase(line, preserveAcronyms ? acronymAwareOptions : CHANGE_CASE_OPTIONS);
        case "dashCase":
          return kebabCase(line, preserveAcronyms ? acronymAwareOptions : CHANGE_CASE_OPTIONS);
        case "kebabUpperCase":
          return kebabCase(line, preserveAcronyms ? acronymAwareOptions : CHANGE_CASE_OPTIONS).toLocaleUpperCase();
        case "constantCase":
          return constantCase(line, preserveAcronyms ? acronymAwareOptions : CHANGE_CASE_OPTIONS);
        case "dotCase":
          return dotCase(line, preserveAcronyms ? acronymAwareOptions : CHANGE_CASE_OPTIONS);
        case "pascalSnakeCase": {
          if (!preserveAcronyms) {
            return pascalSnakeCase(line, CHANGE_CASE_OPTIONS);
          }
          return splitWithAcronyms(line).map(formatWord).join("_");
        }
        case "titleCase": {
          if (!keep.size && !acronymMap.size) {
            return titleCase(line);
          }
          const merged = new Map<string, string>(acronymMap);
          for (const [k, v] of keep) {
            merged.set(k, v);
          }
          return titleCase(line).replace(/[\p{L}\p{N}]+/gu, (word) => merged.get(word.toLowerCase()) ?? word);
        }
        case "sentenceCase": {
          if (!preserveAcronyms) {
            return sentenceCase(line, PRESERVE_PUNCTUATIONS_CHANGE_CASE_OPTIONS);
          }
          let isFirst = true;
          return line.replace(/[\p{L}\p{N}]+/gu, (word) => {
            const matched = acronymMap.get(word.toLowerCase());
            if (isFirst) {
              isFirst = false;
              return matched ?? capitalizeWord(word);
            }
            return matched ?? word.toLocaleLowerCase();
          });
        }
        case "lowerCase":
          return line.toLocaleLowerCase();
        case "upperCase":
          return line.toLocaleUpperCase();
        case "spongeCase":
          return toSpongeCase(line);
        case "swapCase":
          return toSwapCase(line);
        case "separateWithSpaces":
          return (
            preserveAcronyms
              ? splitWithAcronyms(line).map((w) => acronymMap.get(w.toLowerCase()) ?? w)
              : splitWords(line)
          ).join(" ");
        case "separateWithForwardSlashes":
          return (
            preserveAcronyms
              ? splitWithAcronyms(line).map((w) => acronymMap.get(w.toLowerCase()) ?? w)
              : splitWords(line)
          ).join("/");
        case "separateWithBackslashes":
          return (
            preserveAcronyms
              ? splitWithAcronyms(line).map((w) => acronymMap.get(w.toLowerCase()) ?? w)
              : splitWords(line)
          ).join("\\");
      }
    }),
  );
}
