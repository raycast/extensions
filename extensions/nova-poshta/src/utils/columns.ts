import { UI_WIDTHS } from "../card/font-widths";

export function listTextWidth(value: string): number {
  return [...value].reduce((sum, char) => sum + (UI_WIDTHS[char] ?? 0.6), 0);
}

// Raycast lists have no columns and align accessories to the right. Padding every value
// to the same width with non-collapsible spaces makes them line up on the left
export function padToWidth(value: string, width: number): string {
  let result = value;
  let current = listTextWidth(value);
  // Figure, thin, and hair space: from coarse to fine
  for (const space of ["\u2007", "\u2009", "\u200A"]) {
    while (current + UI_WIDTHS[space] <= width) {
      result += space;
      current += UI_WIDTHS[space];
    }
  }
  return result;
}
