import { extractColors } from "./extract";
import { uniqueColors } from "./matrix";

/** Splits on commas, semicolons, spaces and new lines, but never inside parentheses such as rgb(255, 128, 0). */
function splitTopLevel(text: string): string[] {
  const words: string[] = [];
  let depth = 0;
  let word = "";
  for (const char of text) {
    if (char === "(") depth += 1;
    if (char === ")") depth = Math.max(0, depth - 1);
    if (depth === 0 && /[\s,;]/.test(char)) {
      if (word) words.push(word);
      word = "";
    } else {
      word += char;
    }
  }
  if (word) words.push(word);
  return words;
}

/** Reads every color in the text: one per line, separated by commas or spaces, or a copied CSS block. */
export function colorsFromText(text: string): string[] {
  return uniqueColors(splitTopLevel(text).flatMap((word) => extractColors(word)));
}
