import { faker as fakerEN } from "@faker-js/faker/locale/en";
import { normalizeCount } from "../../params";
import { TransformSettings, joinLines } from "../../types";
import { generateLoremIpsum } from "../generateLorem";

export type FakeThingsTextField =
  | "color"
  | "colorCmyk"
  | "food"
  | "animal"
  | "word"
  | "sentence"
  | "paragraph"
  | "loremSentence"
  | "loremParagraph"
  | "isbn"
  | "imei"
  | "company";

export interface FakeThingsTextOptions {
  maxChars?: number;
  exactWordCount?: number;
}

const MAX_EXACT_WORD_COUNT = 10_000;

function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

function generateExactWords(field: FakeThingsTextField, exactWordCount: number): string {
  const words: string[] = [];
  while (words.length < exactWordCount) {
    let chunk: string;
    switch (field) {
      case "color":
        chunk = fakerEN.color.human();
        break;
      case "colorCmyk":
        chunk = fakerEN.color.cmyk({ format: "css" });
        break;
      case "food":
        chunk = fakerEN.food.dish();
        break;
      case "animal":
        chunk = fakerEN.animal.type();
        break;
      case "isbn":
        chunk = fakerEN.commerce.isbn({ variant: 13, separator: "-" });
        break;
      case "imei":
        chunk = fakerEN.phone.imei().replace(/\D/g, "");
        break;
      case "company":
        chunk = fakerEN.company.name();
        break;
      case "word":
      case "sentence":
      case "paragraph":
      case "loremSentence":
      case "loremParagraph":
        chunk = fakerEN.lorem.word();
        break;
      default:
        throw new Error(`Unknown things/text field: "${String(field)}".`);
    }
    for (const part of chunk.trim().split(/\s+/)) {
      if (part) {
        words.push(part);
        if (words.length === exactWordCount) {
          break;
        }
      }
    }
  }
  return words.join(" ");
}

function trimToWordBoundary(text: string, maxChars: number): string {
  if (maxChars <= 0 || text.length <= maxChars) {
    return text;
  }
  const slice = text.slice(0, maxChars);
  if (/\s/.test(text[maxChars])) {
    return slice.trimEnd();
  }
  const lastSpace = slice.search(/\s\S*$/);
  if (lastSpace <= 0) {
    return "";
  }
  return slice.slice(0, lastSpace).trimEnd();
}

export function generateFakeThingsTextWithMeta(
  field: FakeThingsTextField,
  count: number,
  settings: TransformSettings,
  options: FakeThingsTextOptions = {},
): { output: string; warning?: string } {
  const maxChars = options.maxChars ?? 0;
  if (!Number.isInteger(maxChars) || maxChars < 0) {
    throw new Error("Max Characters must be a non-negative integer.");
  }
  const exactWordCount = options.exactWordCount ?? 0;
  if (!Number.isInteger(exactWordCount) || exactWordCount < 0) {
    throw new Error("Exact Word Count must be a non-negative integer.");
  }
  if (exactWordCount > MAX_EXACT_WORD_COUNT) {
    throw new Error(`Exact Word Count cannot exceed ${MAX_EXACT_WORD_COUNT}.`);
  }

  let output: string;
  if (exactWordCount > 0) {
    output = generateExactWords(field, exactWordCount);
  } else if (field === "loremSentence") {
    output = generateLoremIpsum("sentence", count, settings);
  } else if (field === "loremParagraph") {
    output = generateLoremIpsum("paragraph", count, settings);
  } else {
    const n = normalizeCount(count);
    if (field === "paragraph") {
      output = Array.from({ length: n }, () => fakerEN.lorem.paragraph()).join("\n\n");
    } else {
      output = joinLines(
        Array.from({ length: n }, () => {
          switch (field) {
            case "color":
              return fakerEN.color.human();
            case "colorCmyk":
              return fakerEN.color.cmyk({ format: "css" });
            case "food":
              return fakerEN.food.dish();
            case "animal":
              return fakerEN.animal.type();
            case "isbn":
              return fakerEN.commerce.isbn({ variant: 13, separator: "-" });
            case "imei":
              return fakerEN.phone.imei().replace(/\D/g, "");
            case "company":
              return fakerEN.company.name();
            case "word":
              if (maxChars > 0) {
                try {
                  return fakerEN.word.sample({ length: { min: 1, max: maxChars }, strategy: "closest" });
                } catch {
                  return fakerEN.word.sample();
                }
              }
              return fakerEN.word.sample();
            case "sentence":
              return fakerEN.lorem.sentence();
            default:
              throw new Error(`Unknown things/text field: "${String(field)}".`);
          }
        }),
      );
    }
  }

  if (maxChars > 0 && output.length > maxChars) {
    output = trimToWordBoundary(output, maxChars);
    if (exactWordCount > 0) {
      const actualWords = countWords(output);
      if (actualWords < exactWordCount) {
        return {
          output,
          warning: `Exact word count (${exactWordCount}) conflicts with Max Characters (${maxChars}); trimmed to ${actualWords} word${actualWords === 1 ? "" : "s"}.`,
        };
      }
    }
  }

  return { output };
}

export function generateFakeThingsText(
  field: FakeThingsTextField,
  count: number,
  settings: TransformSettings,
  options: FakeThingsTextOptions = {},
): string {
  return generateFakeThingsTextWithMeta(field, count, settings, options).output;
}
