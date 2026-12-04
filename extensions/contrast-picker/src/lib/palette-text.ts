import { extractColors } from "./extract";
import { uniqueColors } from "./matrix";

/** Reads every color in the text: one per line, separated by commas or spaces, or a copied CSS block. */
export function colorsFromText(text: string): string[] {
  const parts = text.split(/[\n,;]+/).flatMap((part) => {
    const trimmed = part.trim();
    if (!trimmed) return [];
    const found = extractColors(trimmed);
    return found.length > 0 ? found : trimmed.split(/\s+/).flatMap((word) => extractColors(word));
  });
  return uniqueColors(parts);
}
