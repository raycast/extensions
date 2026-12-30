import { MAX_OUTPUT_CHARS } from "../../params";
import { segmentGraphemes } from "../../text";
import { joinLines, splitLinesPreserveEmpty } from "../../types";
import { parseDictionaryTerms, tokenizeWordsWithDictionary } from "./shared";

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

export function latinizeText(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[łŁđĐøØßæÆœŒ]/g, (ch) => LATIN_REPLACEMENTS[ch] ?? ch);
}

export function slugifyText(input: string): string {
  return latinizeText(input)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function stripTrailingSeparator(text: string, separator: string): string {
  if (!separator) {
    return text;
  }
  let result = text;
  while (result.endsWith(separator)) {
    result = result.slice(0, -separator.length);
  }
  return result;
}

function truncateSlug(slug: string, separator: string, maxLength: number): string {
  if (maxLength <= 0 || slug.length <= maxLength) {
    return slug;
  }
  if (separator) {
    const slice = slug.slice(0, maxLength);
    if (slug.startsWith(separator, maxLength)) {
      return stripTrailingSeparator(slice, separator);
    }
    const lastSep = slice.lastIndexOf(separator);
    if (lastSep > 0) {
      return stripTrailingSeparator(slice.slice(0, lastSep), separator);
    }
  }
  // Single word longer than maxLength (or empty separator): grapheme-safe cut without trailing separator
  const graphemes = segmentGraphemes(slug);
  let out = "";
  for (const g of graphemes) {
    if (out.length + g.length > maxLength) {
      break;
    }
    out += g;
  }
  return stripTrailingSeparator(out, separator);
}

export function slugifyLines(input: string, unicode: boolean, separator: string, maxLength = 0) {
  if (separator.length > 16) throw new Error("Use a separator of 16 characters or fewer.");
  if (!Number.isInteger(maxLength) || maxLength < 0) {
    throw new Error("Max length must be a non-negative integer.");
  }
  return joinLines(
    splitLinesPreserveEmpty(input).map((line) => {
      let slug: string;
      if (!unicode) {
        slug = slugifyText(line).split("-").join(separator);
      } else {
        const words = line
          .normalize("NFC")
          .toLowerCase()
          .match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}]*(?:\u200c[\p{L}\p{N}\p{M}]+)*/gu);
        slug = words?.join(separator) ?? "";
      }
      return truncateSlug(slug, separator, maxLength);
    }),
  );
}

export function reverseGraphemes(input: string): string {
  return segmentGraphemes(input).reverse().join("");
}

export function separateWords(
  input: string,
  separator: "space" | "forwardSlash" | "backslash",
  custom?: string,
  splitDigits = false,
  compoundWords = "",
): string {
  const sep = custom || (separator === "forwardSlash" ? "/" : separator === "backslash" ? "\\" : " ");
  const compounds = parseDictionaryTerms(compoundWords);
  return joinLines(
    splitLinesPreserveEmpty(input).map((line) => {
      const tokens = tokenizeWordsWithDictionary(line, /[^\p{L}\p{N}]+/gu, compounds);
      if (splitDigits) {
        return tokens
          .flatMap((token) =>
            token.isDictionary ? [token.word] : token.word.split(/(?<=\p{L})(?=\p{N})|(?<=\p{N})(?=\p{L})/u),
          )
          .join(sep);
      }
      return tokens.map((token) => token.word).join(sep);
    }),
  );
}

export function repeatText(input: string, count: number, separator = "", repeatEachLine = false): string {
  if (!Number.isInteger(count) || count < 2) {
    throw new Error("Repeat count must be an integer of at least 2.");
  }
  if (!repeatEachLine) {
    if (input.length * count + separator.length * (count - 1) > MAX_OUTPUT_CHARS) {
      throw new Error("Result would be too large to generate.");
    }
    return separator ? (input + separator).repeat(count - 1) + input : input.repeat(count);
  }

  const eol = input.includes("\r\n") ? "\r\n" : "\n";
  let body = input.replace(/\r\n/g, "\n");
  const hadTrailingNewline = body.endsWith("\n");
  if (hadTrailingNewline) {
    body = body.slice(0, -1);
  }
  const lines = splitLinesPreserveEmpty(body);
  const copyJoin = separator !== "" ? separator : "\n";
  const repeatedLineLens = lines.reduce((sum, line) => sum + line.length * count + copyJoin.length * (count - 1), 0);
  const newlineCount = Math.max(0, lines.length - 1) + (hadTrailingNewline ? 1 : 0);
  if (repeatedLineLens + newlineCount * eol.length > MAX_OUTPUT_CHARS) {
    throw new Error("Result would be too large to generate.");
  }
  const repeated = lines.map((line) => (copyJoin ? (line + copyJoin).repeat(count - 1) + line : line.repeat(count)));
  let out = joinLines(repeated);
  if (eol === "\r\n") {
    out = out.replace(/\n/g, eol);
  }
  if (hadTrailingNewline && out !== "") {
    out += eol;
  }
  return out;
}

export type TextTransformType = "reverseWords" | "reverse" | "latinize" | "slugify" | "nfc" | "nfd" | "nfkc" | "nfkd";

export function transformTextLines(input: string, type: TextTransformType): string {
  return joinLines(
    splitLinesPreserveEmpty(input).map((line) => {
      switch (type) {
        case "reverseWords": {
          const words = line.match(/\S+/gu) ?? [];
          return line.replace(/\S+/gu, () => words.pop() ?? "");
        }
        case "reverse":
          return reverseGraphemes(line);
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
