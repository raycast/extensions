const WORD_SEPARATOR = /\s+/;
const SPACE_OR_COMMA_SEPARATOR = /[\s,]+/;

function dropEmptyItems(items: string[]): string[] {
  return items.filter((item) => item !== "");
}

export function splitWords(text: string): string[] {
  return dropEmptyItems(text.split(WORD_SEPARATOR));
}

export function splitSpaceOrCommaItems(text: string): string[] {
  return dropEmptyItems(text.split(SPACE_OR_COMMA_SEPARATOR));
}
